import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(path) {
  const compiled = { exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module: compiled, exports: compiled.exports, Date, Intl, process });
  return compiled.exports;
}
const { meetingCost, freelanceRate, payFromHourly, bookingCapacity, offsetHours, sharedHours } = load("../src/components/tools/math.ts");
const { errorKind } = load("../src/lib/api.ts");

// Values from the other realm compare by content.
const plain = (value) => JSON.parse(JSON.stringify(value));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} is not ${expected}`);

// Every expectation below is worked out by hand in the comment beside it.

test("meeting cost: salary plus overhead over 2,080 hours, times people, length and a 50-week year", () => {
  // $85,000 + 30% = $110,500; / 2,080 = $53.125 an hour. Six people for an hour: $318.75. Weekly for 50 weeks: $15,937.50.
  assert.deepEqual(plain(meetingCost(6, 85000, 60, 1, 30)), { perMeeting: 318.75, yearly: 15937.5, hoursYear: 300, savedAt30: 7968.75 });
  // $104,000 / 2,080 = $50 an hour. Four people for half an hour: $100. Twice a week: $10,000 a year, 200 people-hours.
  assert.deepEqual(plain(meetingCost(4, 104000, 30, 2, 0)), { perMeeting: 100, yearly: 10000, hoursYear: 200, savedAt30: 0 });
  // Every other week: 25 meetings a year.
  assert.equal(meetingCost(4, 104000, 30, 0.5, 0).yearly, 2500);
});

test("freelance rate: income and expenses grossed up for tax, over the hours that can be billed", () => {
  // 40 h x 65% x 48 weeks = 1,248 h. ($90,000 + $8,000) / 0.75 = $130,666.67. / 1,248 = $104.70.
  const typical = freelanceRate(90000, 8000, 25, 40, 65, 4);
  assert.equal(typical.billableHours, 1248);
  near(typical.gross, 130666.67);
  near(typical.rate, 104.7);
  // 40 h x 50% x 50 weeks = 1,000 h. $60,000 / 0.8 = $75,000. $75 an hour.
  assert.deepEqual(plain(freelanceRate(60000, 0, 20, 40, 50, 2)), { billableHours: 1000, gross: 75000, rate: 75 });
});

test("hourly to salary: the quick answers printed under the calculator", () => {
  // $25 x 40 h x 52 weeks = $52,000; / 12 = $4,333.33; $1,000 a week; $200 a day over 5 days.
  const full = payFromHourly(25, 40, 52, 5);
  assert.equal(full.yearly, 52000);
  near(full.monthly, 4333.33);
  assert.equal(full.weekly, 1000);
  assert.equal(full.daily, 200);
  // $15 x 20 h x 52 = $15,600 a year, $1,300 a month.
  assert.deepEqual(plain(payFromHourly(15, 20, 52, 5)), { hourly: 15, yearly: 15600, monthly: 1300, weekly: 300, daily: 60 });
  assert.equal(payFromHourly(15, 40, 52, 5).yearly, 31200);
  assert.equal(payFromHourly(50, 40, 52, 5).yearly, 104000);
  // Two unpaid weeks at $30 an hour full time: $62,400 - $60,000 = $2,400.
  assert.equal(payFromHourly(30, 40, 52, 5).yearly - payFromHourly(30, 40, 50, 5).yearly, 2400);
  // Salary to hourly: $60,000 / (40 x 52) = $28.85, and back to $60,000.
  near(60000 / (40 * 52), 28.85);
  near(payFromHourly(60000 / (40 * 52), 40, 52, 5).yearly, 60000);
});

test("booking capacity: meetings and the buffers between them that fit the open hours", () => {
  // 8 h at 40% busy = 288 open minutes. 7 x 30 + 6 x 10 = 270 fits; 8 x 30 + 7 x 10 = 310 does not.
  // 7 a day x 5 days = 35 a week = 17.5 hours; 35 x 52 / 12 = 151.67 a month.
  const week = bookingCapacity(8, 5, 30, 10, 40, 0);
  assert.deepEqual([week.perDay, week.perWeek, week.hoursPerWeek], [7, 35, 17.5]);
  near(week.perMonth, 151.67);
  // 8 x 50 + 7 x 10 = 470 of 480 minutes fits; a ninth meeting would need 530.
  assert.equal(bookingCapacity(8, 5, 50, 10, 0, 0).perDay, 8);
  // 4 x 45 + 3 x 15 = 225 of 240 fits; five would need 285.
  assert.equal(bookingCapacity(4, 5, 45, 15, 0, 0).perDay, 4);
  // A cap of 3 wins over the 8 that fit.
  assert.deepEqual(plain(bookingCapacity(8, 5, 60, 0, 0, 3)), { perDay: 3, perWeek: 15, hoursPerWeek: 15, perMonth: 65 });
});

test("booking capacity: an exact fit counts, despite binary fractions", () => {
  // 2.5 h at 80% busy is exactly 30 minutes: one 30-minute meeting, two of 15.
  assert.equal(bookingCapacity(2.5, 5, 30, 0, 80, 0).perDay, 1);
  assert.equal(bookingCapacity(2.5, 5, 15, 0, 80, 0).perDay, 2);
  // 2.5 h at 90% busy is exactly 15 minutes.
  assert.equal(bookingCapacity(2.5, 5, 15, 0, 90, 0).perDay, 1);
  // One minute short of a fit still rounds down: 29 open minutes hold no 30-minute meeting.
  assert.equal(bookingCapacity(29 / 60, 5, 30, 0, 0, 0).perDay, 0);
  assert.equal(bookingCapacity(0, 5, 30, 10, 0, 0).perDay, 0);
});

test("time zone offsets follow daylight saving", () => {
  const january = new Date(Date.UTC(2026, 0, 15, 12));
  const july = new Date(Date.UTC(2026, 6, 15, 12));
  assert.deepEqual(["America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Kolkata", "Pacific/Honolulu", "Australia/Sydney"].map((zone) => offsetHours(zone, january)), [-5, -8, 0, 5.5, -10, 11]);
  assert.deepEqual(["America/New_York", "Europe/London", "Australia/Sydney"].map((zone) => offsetHours(zone, july)), [-4, 1, 10]);
});

test("time zone overlap: the common 9-to-5 pairs printed under the calculator", () => {
  const shared = (offsets, start = 9, end = 17) => { const { shared, overlap } = sharedHours(offsets, start, end); return plain({ shared, overlap }); };
  // New York (-5) and Los Angeles (-8): LA's 9 to 5 is 12 to 8 PM Eastern, so 12 to 5 PM Eastern is shared.
  assert.deepEqual(shared([-5, -8]), { shared: [[12, 17]], overlap: 5 });
  // New York and London (0): London's 9 to 5 is 4 AM to 12 PM Eastern, so 9 AM to 12 PM is shared.
  assert.deepEqual(shared([-5, 0]), { shared: [[9, 12]], overlap: 3 });
  // Los Angeles and London: London's day ends at 9 AM Pacific, as LA's begins.
  assert.deepEqual(shared([-8, 0]), { shared: [], overlap: 0 });
  // All three: New York and LA share 12 to 5, and London has gone home by 12.
  assert.deepEqual(shared([-5, -8, 0]), { shared: [], overlap: 0 });
});

test("time zone overlap: half-hour zones, the date line and overnight shifts", () => {
  const shared = (offsets, start = 9, end = 17) => { const { shared, overlap } = sharedHours(offsets, start, end); return plain({ shared, overlap }); };
  // Kolkata (+5:30) and London (0): London's 9 to 5 is 2:30 to 10:30 PM in Kolkata, so 2:30 to 5 PM is shared.
  assert.deepEqual(shared([5.5, 0]), { shared: [[14.5, 17]], overlap: 2.5 });
  // Honolulu (-10) and Sydney (+11) are 21 hours apart: Sydney's 9 AM is noon the day before in Honolulu,
  // so Honolulu's 12 to 5 PM meets the next Sydney morning.
  assert.deepEqual(shared([-10, 11]), { shared: [[12, 17]], overlap: 5 });
  // A 10 PM to 6 AM shift in one zone is one 8-hour stretch through midnight.
  assert.deepEqual(shared([0, 0], 22, 6), { shared: [[22, 30]], overlap: 8 });
  // Night shift in New York against the same hours in London: 10 PM to 6 AM London is 5 PM to 1 AM Eastern, so 10 PM to 1 AM is shared.
  assert.deepEqual(shared([-5, 0], 22, 6), { shared: [[22, 25]], overlap: 3 });
});

test("a failed public request maps to the message a visitor should see", () => {
  const failed = (status) => Object.assign(new Error("English detail from the API"), { status });
  assert.deepEqual([404, 410].map((status) => errorKind(failed(status))), ["linkInvalid", "linkInvalid"]);
  assert.equal(errorKind(failed(409)), "slotTaken");
  assert.deepEqual([400, 403, 422, 429, 500, 502].map((status) => errorKind(failed(status))), Array(6).fill("generic"));
  // A network failure has no status.
  assert.equal(errorKind(new TypeError("Failed to fetch")), "generic");
  assert.equal(errorKind(null), "generic");
});
