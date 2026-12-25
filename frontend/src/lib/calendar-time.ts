/** Project an instant into wall-clock fields for a calendar grid in the account timezone. */
export function calendarDate(date: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
}

/** Convert a grid date back to an instant for the cached-events range query. */
export function calendarInstant(date: Date, timezone: string): Date {
  const wallTimestamp = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  const target = wallTimestamp(date);
  let instant = target;
  for (let i = 0; i < 4; i++) {
    const difference = target - wallTimestamp(calendarDate(new Date(instant), timezone));
    if (!difference) break;
    instant += difference;
  }
  return new Date(instant);
}

/**
 * A synced event's start and end. An all-day event is dates, in whatever zone it's viewed: start is its
 * first day and end the day after its last, both as midnight here, so format them without a time zone.
 */
export function eventSpan(e: { starts_at: string; ends_at: string; start_date?: string | null; end_date?: string | null }): { start: Date; end: Date } {
  const [start, end] = e.start_date && e.end_date ? [`${e.start_date}T00:00`, `${e.end_date}T00:00`] : [e.starts_at, e.ends_at];
  return { start: new Date(start), end: new Date(end) };
}

/** Every IANA zone the browser knows, UTC included. */
export function timeZones(): string[] {
  try {
    return [...new Set([...Intl.supportedValuesOf("timeZone"), "UTC"])];
  } catch {
    return ["UTC"]; // an old browser: the zones already chosen are still listed beside this
  }
}
