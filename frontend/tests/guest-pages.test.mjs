import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Guest and public pages, found in Safari, Firefox and slow connections. Same tiny harness as dashboard-round2.test.mjs.
const require = createRequire(import.meta.url);
const { createTranslator } = require("use-intl");
const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
const intl = {
  useTranslations: (namespace) => createTranslator({ locale: "en", messages: en, namespace }),
  useLocale: () => "en",
};

function load(path, overrides = {}, globals = {}) {
  const compiled = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module: compiled, exports: compiled.exports, Date, Error, Intl, URL, URLSearchParams, console, setTimeout,
    process: { env: {} },
    require(name) {
      if (name in overrides) return overrides[name];
      if (name === "next-intl") return intl;
      if (name === "@/lib/utils") return { cn: (...values) => values.filter(Boolean).join(" ") };
      if (name.startsWith("@/lib/")) return load(`${name.slice(2)}.ts`);
      if (name === "next/link") return { __esModule: true, default: "Link" };
      if (name.startsWith("@/components/") || name === "lucide-react") return new Proxy({}, { get: (_, key) => key });
      return require(name);
    },
    ...globals,
  });
  return compiled.exports;
}

function harness(path, name, props = {}, options = {}) {
  const slots = [];
  const effects = [];
  let cursor = 0;
  const slot = (make) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = make();
    return index;
  };
  const react = {
    useState(initial) {
      const index = slot(() => (typeof initial === "function" ? initial() : initial));
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
    useRef: (initial) => slots[slot(() => ({ current: initial ?? null }))],
    useMemo: (compute) => compute(),
    useCallback: (callback) => callback,
    useEffect: (effect) => { effects.push(effect); },
    useSyncExternalStore: (_subscribe, get, onServer) => (options.server ? onServer : get)(),
    use: (value) => value,
  };
  const component = load(path, { react, ...options.modules }, options.globals)[name];
  return {
    render() { cursor = 0; return component(props); },
    async mount() {
      effects.length = 0;
      this.render();
      for (const effect of effects.splice(0)) effect();
      await settle();
    },
  };
}

const settle = () => new Promise(setImmediate);

function nodes(tree, predicate) {
  if (!tree || typeof tree !== "object") return [];
  return [
    ...(predicate(tree) ? [tree] : []),
    ...[tree.props?.children].flat(Infinity).flatMap((child) => nodes(child, predicate)),
  ];
}
const find = (tree, predicate) => nodes(tree, predicate)[0];
const text = (node) => (node == null || typeof node === "boolean" ? "" : typeof node === "object" ? [node.props?.children].flat(Infinity).map(text).join("") : String(node));
const failure = (status) => Object.assign(new Error("Nope"), { status });
const byText = (type, label) => (node) => node.type === type && text(node).includes(label);
const guest = {
  "next/navigation": { useParams: () => ({ bookingId: "b1", username: "host", eventSlug: "call" }), useSearchParams: () => new URLSearchParams("token=t") },
};
const api = (apiFetch) => ({ ...load("lib/api.ts"), apiFetch });
const booking = {
  id: "b1", status: "confirmed", username: "host-7", host_name: "Hanna Host", event_slug: "call", event_type_name: "Call",
  visitor_name: "Guest", visitor_email: "guest@example.com", starts_at: "2030-01-07T10:00:00Z", ends_at: "2030-01-07T10:30:00Z", duration_minutes: 30, price_cents: null,
};
const event = { id: "e1", name: "Intro call", slug: "call", duration_minutes: 30, color: "#000", host_name: "Hanna Host", price_cents: null, description: "Say hello", location: null };

test("an outage on a guest's link offers another try; only a dead link is called missing", async () => {
  for (const [path, props, missing] of [
    ["app/[locale]/bookings/[bookingId]/cancel/page.tsx", {}, en.manageBooking.notFoundTitle],
    ["app/[locale]/bookings/[bookingId]/reschedule/page.tsx", {}, en.manageBooking.notFoundTitle],
    ["app/[locale]/invoice/[token]/page.tsx", { params: { token: "t" } }, en.invoiceView.unavailable],
    ["components/booking/booking-flow.tsx", {}, en.booking.unavailableTitle],
  ]) {
    for (const status of [404, 422, 500, 429, undefined]) {
      const page = harness(path, "default", props, { modules: { ...guest, "@/lib/api": api(async () => { throw failure(status); }) } });
      await page.mount();
      const tree = page.render();
      const dead = status === 404 || status === 422;
      assert.equal(text(tree).includes(missing) || tree.props.title === missing, dead, `${path} ${status}`);
      assert.equal(Boolean(find(tree, (node) => node.type === "LoadFailed")), !dead, `${path} ${status}`);
    }
  }
});

test("a booking page that can't reach the API isn't called missing", async () => {
  for (const [answer, expected] of [[{ ok: false, status: 404 }, null], [{ ok: false, status: 409 }, null], [{ ok: false, status: 503 }, undefined], [null, undefined]]) {
    const { getPublicBookingProfile } = load("lib/public-booking-profile.ts", { react: { cache: (f) => f } }, {
      AbortSignal, encodeURIComponent, fetch: async () => { if (!answer) throw new Error("down"); return answer; },
    });
    assert.equal(await getPublicBookingProfile("host"), expected);
  }
});

test("a booking can be moved after its event type is switched off, and names the host", async () => {
  const page = harness("app/[locale]/bookings/[bookingId]/reschedule/page.tsx", "default", {}, {
    modules: { ...guest, "@/lib/api": api(async (path) => {
      if (path.includes("/slots")) return [];
      if (path.startsWith("/api/public/bookings/b1")) return booking;
      throw failure(404); // the event type is off, so its public page is gone
    }) },
  });
  await page.mount();
  await settle();
  const tree = page.render();
  assert.ok(text(tree).includes(en.manageBooking.reschedule.title));
  assert.ok(text(tree).includes("Call with Hanna Host"));

  const cancel = harness("app/[locale]/bookings/[bookingId]/cancel/page.tsx", "default", {}, { modules: { ...guest, "@/lib/api": api(async () => booking) } });
  await cancel.mount();
  assert.ok(text(cancel.render()).includes("With Hanna Host."));
});

test("the meeting's name is in the first HTML; dates and times wait for the guest's own clock", async () => {
  const calls = [];
  const options = { modules: { ...guest, "@/lib/api": api(async (path) => { calls.push(path); return []; }) } };
  const onServer = harness("components/booking/booking-flow.tsx", "default", { initialEvent: event }, { ...options, server: true });
  const html = onServer.render();
  assert.ok(text(html).includes("Intro call"));
  assert.equal(find(html, (node) => node.type === "CalendarPicker" || node.type === "TimeSlots"), undefined);
  const page = harness("components/booking/booking-flow.tsx", "default", { initialEvent: event }, options);
  await page.mount();
  assert.ok(find(page.render(), (node) => node.type === "CalendarPicker"));
  assert.ok(!calls.includes("/api/public/host/call"), "the event type came with the page");
});

test("cancelling moves focus to the result", async () => {
  const page = harness("app/[locale]/bookings/[bookingId]/cancel/page.tsx", "default", {}, { modules: { ...guest, "@/lib/api": api(async () => booking) } });
  await page.mount();
  await find(page.render(), byText("Button", en.manageBooking.cancel.confirm)).props.onClick();
  assert.equal(text(find(page.render(), (node) => node.type === "DoneHeading")), en.manageBooking.cancel.doneTitle);
  let focused = 0;
  load("components/booking/done-heading.tsx").DoneHeading({ children: "Done" }).props.ref({ focus() { focused++; } });
  assert.equal(focused, 1);
});

test("no server page reaches the scenes, which would put Three.js in its first bundle", () => {
  const src = new URL("../src/", import.meta.url).pathname;
  const seen = new Set();
  const visit = (file) => {
    if (!file || seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    if (/^\s*["']use client["']/.test(code)) return;
    for (const [, name] of code.matchAll(/(?:from\s+|import\s*\(?\s*)["']([^"']+)["']/g)) {
      const base = name.startsWith("@/") ? src + name.slice(2) : name.startsWith(".") ? join(dirname(file), name) : null;
      if (base) visit(["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => base + end).find((path) => existsSync(path) && statSync(path).isFile()));
    }
  };
  for (const file of readdirSync(`${src}app`, { recursive: true })) if (/(page|layout|loading)\.tsx$/.test(file)) visit(`${src}app/${file}`);
  assert.ok(seen.size > 50);
  assert.deepEqual([...seen].filter((file) => file.includes("/booking/scenes/") && !file.endsWith("/types.ts")), []);
});

test("hours carry each language's own unit", () => {
  const { fmtHours } = load("lib/invoicing.ts");
  assert.deepEqual(["en", "de", "nl", "ko", "zh"].map((locale) => fmtHours("2.5", locale).replace(/\s/g, " ")), ["2.50h", "2,50h", "2,50 u", "2.50시간", "2.50小时"]);
});

test("every status an emailed schedule can end in has a label", () => {
  const services = new URL("../../backend/app/services/", import.meta.url);
  const source = ["email_import.py", "booking_agent.py", "meeting_agent.py"].map((file) => readFileSync(new URL(file, services), "utf8")).join("\n");
  const statuses = new Set([...source.matchAll(/"(meeting_(?:reply|error|[a-z]+ed))"/g)].map((match) => match[1]));
  assert.ok(statuses.size >= 6);
  assert.deepEqual([...statuses].filter((status) => !en.emailSchedules.status[status]), []);
});

test("input patterns compile the way browsers compile them", () => {
  const src = new URL("../src/", import.meta.url).pathname;
  const patterns = readdirSync(src, { recursive: true }).filter((file) => file.endsWith(".tsx"))
    .flatMap((file) => [...readFileSync(src + file, "utf8").matchAll(/\spattern="([^"]+)"/g)].map((match) => match[1]));
  assert.ok(patterns.length);
  for (const pattern of patterns) assert.doesNotThrow(() => new RegExp(pattern, "v"), pattern);
});

test("every page that asks for the session sits under a layout that provides it", () => {
  const app = new URL("../src/app/[locale]/", import.meta.url).pathname.replaceAll("%5B", "[").replaceAll("%5D", "]");
  const missing = readdirSync(app, { recursive: true }).filter((file) => {
    if (!file.endsWith("page.tsx") || !/import \{[^}]*\} from "@clerk\/nextjs"/.test(readFileSync(app + file, "utf8"))) return false;
    for (let dir = dirname(file); ; dir = dirname(dir)) {
      if (existsSync(join(app, dir, "layout.tsx")) && /<LocalizedClerkProvider>/.test(readFileSync(join(app, dir, "layout.tsx"), "utf8"))) return false;
      if (dir === ".") return true;
    }
  });
  assert.deepEqual(missing, []);
});

test("decorative clips are not a tab stop (Firefox focuses any video)", () => {
  const { HeroTray, HeroTrayPhone } = load("components/landing/bw/hero-tray.tsx", { react: { useRef: () => ({}), useState: (value) => [value], useEffect() {} } });
  for (const tray of [HeroTray(), HeroTrayPhone()]) assert.equal(find(tray, (node) => node.type === "video").props.tabIndex, -1);
});

test("losing the connection is said in the page's language, not the browser's own words", async () => {
  const api = load("lib/api.ts", {}, { fetch: async () => { throw new TypeError("Load failed"); } });
  api.setErrorTexts({ offline: "Keine Verbindung.", failed: "Fehler." });
  const error = await api.apiFetch("/api/clients").catch((e) => e);
  assert.equal(error.message, "Keine Verbindung.");
  assert.equal(api.errorKind(error), "offline");
  assert.equal(api.isOutage(error), true);
  const crashed = load("lib/api.ts", {}, { fetch: async () => ({ ok: false, status: 500, json: async () => { throw new SyntaxError("<html>"); } }) });
  crashed.setErrorTexts({ offline: "", failed: "Fehler." });
  assert.equal((await crashed.apiFetch("/api/clients").catch((e) => e)).message, "Fehler.");
});
