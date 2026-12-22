import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const compiled = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/booking-time.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { module: compiled, exports: compiled.exports, require: createRequire(import.meta.url), Date, Intl });
const { slotDates } = compiled.exports;

test("the guest's today also asks for the day before, where a host behind them is still on it", () => {
  const now = new Date(2026, 11, 23, 3, 0);
  assert.deepEqual([...slotDates(new Date(2026, 11, 23), now)], ["2026-12-22", "2026-12-23"]);
});

test("any later day asks for that day only", () => {
  const now = new Date(2026, 11, 23, 3, 0);
  assert.deepEqual([...slotDates(new Date(2026, 11, 24), now)], ["2026-12-24"]);
  assert.deepEqual([...slotDates(new Date(2027, 0, 1), now)], ["2027-01-01"]);
});
