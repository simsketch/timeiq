import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Every competitor fact on /compare must cite the competitor's own page.
const dir = new URL("../src/components/compare/data/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
// The feature ids in GROUPS, e.g. ["bookingLink", "Personal booking page"].
const grid = readFileSync(new URL("../src/components/compare/competitors.ts", import.meta.url), "utf8");
const ids = [...grid.split("export const GROUPS")[1].split("] as const")[0].matchAll(/\["(\w+)", "/g)].map((m) => m[1]).sort();

test("each competitor has every grid feature, each with a mark and an https source", () => {
  assert.ok(files.length >= 8);
  assert.ok(ids.length >= 36, `found ${ids.length} feature ids`);
  for (const f of files) {
    const d = JSON.parse(readFileSync(new URL(f, dir)));
    assert.deepEqual(Object.keys(d.marks).sort(), ids, f);
    for (const [id, c] of Object.entries(d.marks)) {
      assert.ok(["yes", "partial", "no"].includes(c.mark), `${f} ${id}`);
      assert.match(c.source, /^https:\/\//, `${f} ${id}`);
    }
    assert.match(d.pricingUrl, /^https:\/\//, f);
  }
});
