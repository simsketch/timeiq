import { NativeModule, requireOptionalNativeModule } from "expo";
import { type AvailabilitySummary } from "@/components/share-availability";
import { bookingItems, isCalendarHidden, syncedItems } from "@/components/week-calendar";
import type { Booking, CachedEvent, CalendarSource, useApi } from "@/lib/api";
import { allDayIso, isoDate, zoneDayStart } from "@/lib/time";
import { onForget } from "@/lib/use-me";

declare class WidgetSnapshot extends NativeModule<{ onLink: () => void }> {
  write(json: string | null): void;
  takeLink(): string | null;
}
/** iOS only: modules/widget-snapshot. Android has no widgets. */
export const widgets = requireOptionalNativeModule<WidgetSnapshot>("WidgetSnapshot");

let session = 0;
let savedAt = 0;
// Signed out, account deleted or session ended: a save still in flight can't bring the old account's day back.
onForget(() => {
  session++;
  savedAt = 0;
  widgets?.write(null);
});

const DAY = 86_400_000;

/**
 * Save today's agenda and the next week's open times for the widgets and Siri (widgets/Agenda.swift reads them).
 * The session token never goes there, so only the app can refresh it. A failure keeps the last save, which ages out in a day.
 */
export async function saveWidgets(api: ReturnType<typeof useApi>, ifOlderThan = 0): Promise<void> {
  if (!widgets || Date.now() - savedAt < ifOlderThan) return;
  const mine = session;
  const now = new Date();
  const range = `start=${new Date(+now - DAY).toISOString()}&end=${new Date(+now + 2 * DAY).toISOString()}`;
  const [summary, confirmed, pending, events, calendars] = await Promise.all([
    api<AvailabilitySummary>("/api/availability/summary?days=7"),
    api<Booking[]>("/api/bookings?status=confirmed"),
    api<Booking[]>("/api/bookings?status=pending_payment"),
    api<CachedEvent[]>(`/api/calendars/cached-events?${range}`),
    api<CalendarSource[]>("/api/calendars"),
  ]);
  // Signed out meanwhile, or a save that started later has finished (the app and a background update can overlap).
  if (mine !== session || +now < savedAt) return;
  const zone = summary.timezone;
  /** Midnight in `zone` at the start of an all-day event's date. */
  const midnight = (d: Date) => zoneDayStart(now, zone, (Date.parse(allDayIso(d)) - Date.parse(isoDate(now, zone))) / DAY);
  const items = [...bookingItems([...confirmed, ...pending]), ...syncedItems(events)]
    .filter((i) => !isCalendarHidden(i.calendarId))
    .map((i) => ({
      title: i.title,
      start: +(i.allDay ? midnight(i.start) : i.start),
      end: +(i.allDay ? midnight(i.end) : i.end),
      allDay: Boolean(i.allDay),
      booking: i.kind === "booking" ? i.id : undefined,
    }))
    .filter((i) => i.end > +now && i.start < +now + 2 * DAY);
  // A hidden calendar still blocks these times, as it does on the booking page. A calendar that stopped syncing can't, so then they're unknown.
  const free = calendars.some((c) => c.sync_status === "broken")
    ? undefined
    : summary.days.flatMap((d) => d.windows).map((w) => ({ start: Date.parse(w.start), end: Date.parse(w.end) }));
  widgets.write(JSON.stringify({ savedAt: +now, zone, items, free, freeThrough: +zoneDayStart(now, zone, summary.days.length) }));
  savedAt = +now;
}
