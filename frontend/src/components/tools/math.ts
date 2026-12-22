/** The calculators' arithmetic, kept free of React and imports so tests/tools-math.test.mjs can run it. */

/** Salary time a recurring meeting uses: 2,080 paid hours a year, meetings held 50 weeks of it. */
export function meetingCost(people: number, salary: number, minutes: number, perWeek: number, overheadPct: number) {
  const hourly = (salary * (1 + overheadPct / 100)) / 2080;
  const perMeeting = hourly * people * (minutes / 60);
  const yearly = perMeeting * perWeek * 50;
  return { perMeeting, yearly, hoursYear: people * (minutes / 60) * perWeek * 50, savedAt30: yearly * (1 - 30 / minutes) };
}

/** The rate that leaves `income` after expenses and taxes (a share of revenue), billing only part of the week. */
export function freelanceRate(income: number, expenses: number, taxPct: number, hours: number, billablePct: number, weeksOff: number) {
  const billableHours = hours * (billablePct / 100) * (52 - weeksOff);
  const gross = (income + expenses) / (1 - taxPct / 100);
  return { billableHours, gross, rate: gross / billableHours };
}

/** An hourly rate as pay per year, month, week and day. */
export function payFromHourly(hourly: number, hours: number, weeks: number, days: number) {
  const yearly = hourly * hours * weeks;
  return { hourly, yearly, monthly: yearly / 12, weekly: hourly * hours, daily: (hourly * hours) / days };
}

/** Meetings that fit in the open part of a day with a buffer between them (none needed after the last). */
export function bookingCapacity(hoursPerDay: number, days: number, length: number, buffer: number, busyPct: number, cap: number) {
  const open = (hoursPerDay * 60 * (100 - busyPct)) / 100;
  // The nudge keeps an exact fit from flooring down a meeting: 2.5 hours at 80% busy is 30 minutes, not 29.999….
  const fit = Math.floor((open + buffer) / Math.max(length + buffer, 1) + 1e-9);
  const perDay = cap > 0 ? Math.min(fit, cap) : fit;
  const perWeek = perDay * days;
  return { perDay, perWeek, hoursPerWeek: (perWeek * length) / 60, perMonth: (perWeek * 52) / 12 };
}

/** Offset of a zone from UTC, in hours, on a given day. */
export function offsetHours(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return (asUtc - at.getTime()) / 3_600_000;
}

/** A window [from, to) in the first zone's hours, folded onto its 0–24 day. */
export function strip(from: number, to: number): [number, number][] {
  const segs: [number, number][] = [];
  for (let k = -48; k <= 48; k += 24) {
    const a = Math.max(from + k, 0);
    const b = Math.min(to + k, 24);
    if (b > a) segs.push([a, b]);
  }
  return segs.sort((x, y) => x[0] - y[0]);
}

function intersect(xs: [number, number][], ys: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of xs) {
    for (const [c, d] of ys) {
      const lo = Math.max(a, c);
      const hi = Math.min(b, d);
      if (hi > lo) out.push([lo, hi]);
    }
  }
  return out.sort((x, y) => x[0] - y[0]);
}

/**
 * The hours every zone is inside its start–end workday, in the first zone's hours.
 * `offsets` are each zone's hours from UTC, first zone first.
 */
export function sharedHours(offsets: number[], start: number, end: number) {
  // Each zone's working window, expressed in the first zone's hours. An end at or
  // before the start is an overnight shift that finishes the next morning.
  const windows = offsets.map((offset) => {
    const shift = offsets[0] - offset;
    return [start + shift, (end > start ? end : end + 24) + shift] as const;
  });
  // Workdays repeat every 24 hours, so intersect them folded onto one day: across the
  // date line, a Honolulu afternoon meets the next Sydney morning.
  const folded = windows.slice(1).reduce((acc, [a, b]) => intersect(acc, strip(a, b)), strip(windows[0][0], windows[0][1]));
  // Rejoin a shared stretch that runs through the first zone's midnight.
  const shared: [number, number][] = folded.map(([a, b]) => [a, b]);
  if (shared.length > 1 && shared[0][0] === 0 && shared[shared.length - 1][1] === 24) {
    const first = shared.shift()!;
    shared[shared.length - 1][1] = 24 + first[1];
  }
  return { windows, folded, shared, overlap: shared.reduce((t, [a, b]) => t + (b - a), 0) };
}
