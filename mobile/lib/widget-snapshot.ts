import { NativeModule, requireOptionalNativeModule } from "expo";
import { type AvailabilitySummary } from "@/components/share-availability";
import { bookingItems, isCalendarHidden, syncedItems } from "@/components/week-calendar";
import type { Booking, CachedEvent, CalendarSource, EventType, useApi } from "@/lib/api";
import { isoDate, zoneDayStart } from "@/lib/time";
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
 * Save today's agenda and the next week's open times for the widgets, Siri and the Apple Watch (widgets/Agenda.swift reads them).
 * The session token never goes there, so only the app can refresh it. A failure keeps the last save, which ages out in a day.
 */
export async function saveWidgets(api: ReturnType<typeof useApi>, ifOlderThan = 0): Promise<void> {
  if (!widgets || Date.now() - savedAt < ifOlderThan) return;
  const mine = session;
  const now = new Date();
  const range = `start=${new Date(+now - DAY).toISOString()}&end=${new Date(+now + 2 * DAY).toISOString()}`;
  const [summary, confirmed, pending, events, calendars, types] = await Promise.all([
    api<AvailabilitySummary>("/api/availability/summary?days=7"),
    api<Booking[]>("/api/bookings?status=confirmed"),
    api<Booking[]>("/api/bookings?status=pending_payment"),
    api<CachedEvent[]>(`/api/calendars/cached-events?${range}`),
    api<CalendarSource[]>("/api/calendars"),
    // Only for the watch's event details, which do without it.
    api<EventType[]>("/api/event-types").catch(() => []),
  ]);
  // Signed out meanwhile, or a save that started later has finished (the app and a background update can overlap).
  if (mine !== session || +now < savedAt) return;
  const zone = summary.timezone;
  /** Midnight in `zone` at the start of an all-day event's date. */
  const midnight = (date: string) => zoneDayStart(now, zone, (Date.parse(date) - Date.parse(isoDate(now, zone))) / DAY);
  const bookings = [...confirmed, ...pending];
  const typeOf = new Map(types.map((t) => [String(t.id), t]));
  /** A call link, or a place in words. */
  const where = new Map<string, string | null | undefined>([
    ...bookings.map((b) => [String(b.id), typeOf.get(String(b.event_type_id))?.location] as const),
    ...events.map((e) => [`synced-${e.id}`, e.meeting_url] as const),
  ]);
  const isLink = (s?: string | null) => /^https?:\/\//i.test(s ?? "");
  const items = [...bookingItems(bookings, Object.fromEntries(types.map((t) => [String(t.id), t.name]))), ...syncedItems(events)]
    .filter((i) => !isCalendarHidden(i.calendarId))
    .map((i) => ({
      title: i.title,
      start: +(i.allDay ? midnight(i.startDate!) : i.start),
      end: +(i.allDay ? midnight(i.endDate!) : i.end),
      allDay: Boolean(i.allDay),
      booking: i.kind === "booking" ? i.id : undefined,
      detail: i.label,
      link: isLink(where.get(i.id)) ? where.get(i.id) : undefined,
      place: isLink(where.get(i.id)) ? undefined : where.get(i.id)?.slice(0, 200) || undefined,
    }))
    .filter((i) => i.end > +now && i.start < +now + 2 * DAY);
  // A hidden calendar still blocks these times, as it does on the booking page. A calendar that stopped syncing can't, so then they're unknown.
  const free = calendars.some((c) => c.sync_status === "broken")
    ? undefined
    : summary.days.flatMap((d) => d.windows).map((w) => ({ start: Date.parse(w.start), end: Date.parse(w.end) }));
  widgets.write(JSON.stringify({ savedAt: +now, zone, items, free, freeThrough: +zoneDayStart(now, zone, summary.days.length) }));
  savedAt = +now;
}
