import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// Every competitor fact on /compare must cite the competitor's own page.
const dir = new URL("../src/components/compare/data/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));

test("each competitor has all 31 features, each with a mark and an https source", () => {
  assert.ok(files.length >= 8);
  const ids = Object.keys(JSON.parse(readFileSync(new URL(files[0], dir))).marks).sort();
  assert.equal(ids.length, 31);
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
