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
 * The calendar date of an all-day event's start or end. Those are saved as midnight in the zone
 * the calendar was synced in (the account's, or UTC for Outlook), so the date is read from UTC,
 * never from the zone being viewed: 11:00 UTC or later is the next date's midnight east of UTC,
 * anything earlier is that date's midnight west of it.
 * shortcut: wrong by a day for zones at UTC+14 and UTC-11/-12; exact once the API sends all-day events as dates.
 */
export function allDayDate(instant: Date): Date {
  const d = new Date(instant.getTime() + 13 * 3_600_000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
