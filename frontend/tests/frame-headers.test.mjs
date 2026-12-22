import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server.js";

const require = createRequire(import.meta.url);

function loadModule(path, mockRequire = require) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const compiled = { exports: {} };
  vm.runInNewContext(source, { module: compiled, exports: compiled.exports, require: mockRequire, process });
  return compiled.exports;
}

const load = (path, mockRequire) => loadModule(path, mockRequire).default;

// Resolve the app's "@/..." alias to its TypeScript source under src/.
function requireApp(name) {
  if (name.startsWith("@/")) return loadModule(`../src/${name.slice(2)}.ts`, requireApp);
  return require(name);
}

const nextConfig = load("../next.config.ts");

function middleware() {
  const calls = { clerk: 0, protected: 0 };
  const run = load("../src/middleware.ts", (name) => {
    if (name === "@clerk/nextjs/server") return {
      clerkMiddleware: (handler) => async (request) => {
        calls.clerk++;
        return await handler(Object.assign(async () => ({ userId: null }), { protect: async () => { calls.protected++; } }), request) || NextResponse.next();
      },
      createRouteMatcher: (patterns) => (request) => patterns.some((pattern) => new RegExp(`^${pattern}$`).test(request.nextUrl.pathname)),
    };
    return requireApp(name);
  });
  return { run, calls };
}

async function response(path) {
  const url = `https://timeiq.example${path}`;
  const headers = (await unstable_getResponseFromNextConfig({ url, nextConfig: { headers: nextConfig.headers } })).headers;
  const m = middleware();
  const result = await m.run(new NextRequest(url), {});
  result.headers.forEach((value, name) => headers.set(name, value));
  return { headers, calls: m.calls };
}

test("embed query parameters cannot remove authenticated page framing protection", async () => {
  for (const path of ["/settings", "/settings?embed=1", "/calendars?embed=1", "/bookings?embed=1"]) {
    const { headers, calls } = await response(path);
    assert.equal(headers.get("Content-Security-Policy"), "frame-ancestors 'self'", path);
    assert.equal(headers.get("X-Frame-Options"), "SAMEORIGIN", path);
    assert.equal(calls.clerk, 1);
    if (!path.startsWith("/bookings")) assert.equal(calls.protected, 1);
  }
});

test("only a single exact embed flag on a booking page allows third-party frames and skips Clerk", async () => {
  for (const path of ["/book/host?embed=1", "/book/host/call?embed=1"]) {
    const { headers, calls } = await response(path);
    assert.equal(headers.get("Content-Security-Policy"), "frame-ancestors *", path);
    assert.equal(headers.get("X-Frame-Options"), null, path);
    assert.equal(calls.clerk, 0);
  }
  for (const query of ["", "?embed=0", "?embed=true", "?embed=1&embed=1", "?embed=1&embed=0"]) {
    const { headers, calls } = await response(`/book/host/call${query}`);
    assert.equal(headers.get("Content-Security-Policy"), "frame-ancestors 'self'", query);
    assert.equal(headers.get("X-Frame-Options"), "SAMEORIGIN", query);
    assert.equal(calls.clerk, 1);
  }
});

test("consent stays unframeable with an embed flag", async () => {
  const { headers, calls } = await response("/oauth/consent?embed=1");
  assert.equal(headers.get("Content-Security-Policy"), "frame-ancestors 'none'");
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.equal(calls.protected, 1);
});

test("pages rewrite to a per-locale internal path; the address bar and route handlers stay put", async () => {
  const rewrite = async (path, headers = {}) => {
    const result = await middleware().run(new NextRequest(`https://timeiq.example${path}`, { headers }), {});
    const target = result.headers.get("x-middleware-rewrite");
    return target && new URL(target).pathname + new URL(target).search;
  };
  assert.equal(await rewrite("/"), "/en");
  assert.equal(await rewrite("/", { "accept-language": "en-US,de;q=0.5" }), "/en");
  assert.equal(await rewrite("/", { "accept-language": "de-CH,de;q=0.9" }), "/de");
  assert.equal(await rewrite("/", { cookie: "NEXT_LOCALE=fr", "accept-language": "de" }), "/fr");
  assert.equal(await rewrite("/", { cookie: "NEXT_LOCALE=xx", "accept-language": "es" }), "/es");
  assert.equal(await rewrite("/?utm_content=free-meetings", { "accept-language": "es" }), "/es/lp/free-meetings?utm_content=free-meetings");
  assert.equal(await rewrite("/pricing", { cookie: "NEXT_LOCALE=de" }), "/de/pricing");
  assert.equal(await rewrite("/book/host/call?embed=1", { cookie: "NEXT_LOCALE=de" }), "/de/book/host/call?embed=1");
  for (const path of ["/api/health", "/ios", "/android", "/robots.txt", "/sitemap.xml"]) assert.equal(await rewrite(path), null, path);
});

// Pages anyone may open. A new page must be listed here or protected in src/middleware.ts.
// /bookings covers guests' cancel and reschedule links; the dashboard layout guards the list page itself.
const PUBLIC_PAGES = ["/", "/lp", "/sign-in", "/sign-up", "/book", "/bookings", "/invoice", "/pricing", "/mcp", "/billing/checkout", "/billing/welcome",
  "/imports/undo", "/email-addresses/confirm", "/meet", "/tools", "/blog", "/compare", "/privacy", "/terms", "/support", "/share-image"];

test("signed-in pages are protected, public pages are open, and unknown paths reach the 404", async () => {
  const protectedCalls = async (path) => (await response(path)).calls.protected;
  const pages = readdirSync(new URL("../src/app/[locale]/", import.meta.url), { recursive: true })
    .filter((file) => /(^|\/)page\.tsx$/.test(file) && !file.startsWith("[...rest]"))
    .map((file) => "/" + file.split("/").slice(0, -1).filter((part) => !/^\(|^\[\[/.test(part)).map((part) => part.replace(/^\[.*\]$/, "x")).join("/"));
  assert.ok(pages.length > 40);
  for (const path of pages) {
    const open = PUBLIC_PAGES.some((prefix) => path === prefix || (prefix !== "/" && path.startsWith(`${prefix}/`)));
    assert.equal(await protectedCalls(path), open ? 0 : 1, path);
  }
  for (const path of ["/settings/anything", "/billing/success", "/oauth/consent"]) assert.equal(await protectedCalls(path), 1, path);
  for (const path of ["/does-not-exist", "/blog/nope", "/timezone", "/invoice/token", "/bookings/1/cancel", "/billing", "/en"]) assert.equal(await protectedCalls(path), 0, path);
});
