// Sample data for App Store screenshots (SCREENSHOT_MODE only). Never reached in production builds.
import type { AvailabilityRule, BillingStatus, Booking, CachedEvent, CalendarSource, EventType, Me } from "./api";
import { wallParts, zoneTime } from "./time";

const ZONE = "America/New_York";
const now = new Date();
const monday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, weekday: "short" }).format(now));
/** An instant this week: `day` 0 = Monday, at h:mm in New York. */
const at = (day: number, h: number, m = 0) => zoneTime(now, ZONE, day - monday, h * 60 + m).toISOString();
const ago = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const today = monday;
const tomorrow = Math.min(today + 1, 6);

const me: Me = {
  id: "u_maya",
  username: "maya",
  email: "maya@example.com",
  name: "Maya Chen",
  timezone: ZONE,
  image_url: null,
  invoicing_enabled: false,
  weekly_hours_target: 30,
  weekly_summary_enabled: true,
};

const eventTypes: EventType[] = [
  { id: "et_intro", name: "Intro call", slug: "intro", duration: 30, location: "Google Meet", is_active: true, description: "A quick hello to see how I can help.", color: "#6366f1", buffer_time: 10 },
  { id: "et_strategy", name: "Strategy session", slug: "strategy", duration: 60, location: "Zoom", is_active: true, description: "A focused hour on your plan.", price_cents: 15000, currency: "usd", buffer_time: 15 },
  { id: "et_coffee", name: "Coffee chat", slug: "coffee", duration: 45, location: "Corner Cafe", is_active: true, description: "In person, my treat." },
];

const booking = (id: string, type: string, name: string, email: string, start: string, end: string, status = "confirmed", notes: string | null = null): Booking => ({
  id, event_type_id: type, visitor_name: name, visitor_email: email, visitor_notes: notes, starts_at: start, ends_at: end, timezone: ZONE, status, price_cents: null, currency: "usd",
});

const bookings: Booking[] = [
  booking("b1", "et_intro", "Jordan Patel", "jordan@example.com", at(today, 11), at(today, 11, 30), "confirmed", "Excited to talk about the new site."),
  booking("b2", "et_strategy", "Priya Raman", "priya@example.com", at(today, 14), at(today, 15)),
  { ...booking("b3", "et_coffee", "Sam Okafor", "sam@example.com", at(tomorrow, 10), at(tomorrow, 10, 45)), guest_responses: { "sam@example.com": "accepted" } },
  booking("b4", "et_intro", "Elena García", "elena@example.com", at(3, 13), at(3, 13, 30)),
  booking("b5", "et_strategy", "Chris Novak", "chris@example.com", at(4, 10), at(4, 11), "pending_payment"),
  booking("b6", "et_intro", "Aisha Bello", "aisha@example.com", at(-3, 15), at(-3, 15, 30)),
];

const event = (id: string, src: string, srcName: string, title: string, start: string, end: string): CachedEvent => ({
  id, calendar_source_id: src, title, starts_at: start, ends_at: end, is_all_day: false, start_date: null, end_date: null, source_name: srcName,
});

const events: CachedEvent[] = [0, 1, 2, 3, 4].flatMap((d) => [
  event(`standup${d}`, "cal_google", "Work", "Team standup", at(d, 9), at(d, 9, 30)),
  event(`pickup${d}`, "cal_school", "Lincoln Elementary", "School pickup", at(d, 15, 15), at(d, 15, 45)),
]).concat([
  event("dentist", "cal_google", "Family", "Dentist", at(2, 8), at(2, 8, 45)),
  event("lunch", "cal_google", "Work", "Lunch with Dana", at(today, 12, 30), at(today, 13, 15)),
  // The 8 games and practices from the "Spring soccer schedule.pdf" import below: this week, next, and the one after.
]).concat([1, 3, 5, 8, 10, 12, 15, 17].map((d) =>
  d % 7 === 5
    ? event(`riverside${d}`, "cal_email", "From email", d === 5 ? "Riverside FC vs Lakeview" : "Riverside FC vs Northgate", at(d, 10), at(d, 11, 30))
    : event(`riverside${d}`, "cal_email", "From email", "Riverside FC practice", at(d, 17, 30), at(d, 18, 45))
));

/** The Import screen's "Added 8 events" card for the same schedule. */
export const screenshotImport = {
  id: "imp_soccer",
  status: "imported",
  name: "Spring soccer schedule",
  events: events
    .filter((e) => e.calendar_source_id === "cal_email")
    .map((e) => ({ title: e.title ?? "", starts_at: e.starts_at, ends_at: e.ends_at, is_all_day: false, start_date: null })),
};

const imports = [
  { id: "imp_soccer", sender: "coach@example.com", subject: "Spring soccer schedule.pdf", status: "imported", event_count: 8, error: null, created_at: ago(190) },
];

const calendars: CalendarSource[] = [
  { id: "cal_google", type: "google", name: "maya@example.com", ics_url: null, is_active: true, last_synced_at: ago(3), sync_status: "ok", last_sync_error: null },
  { id: "cal_school", type: "ics_url", name: "Lincoln Elementary", ics_url: "https://lincoln.k12.example/calendar.ics", is_active: true, last_synced_at: ago(12), sync_status: "ok", last_sync_error: null },
];

/** What iOS would list on the "use this iPhone's calendars" screen; the first three are the ones it picks. */
export const screenshotDeviceCalendars = [
  { id: "d_home", title: "Home", account: "iCloud", busy: true },
  { id: "d_family", title: "Family", account: "iCloud", busy: true },
  { id: "d_work", title: "Work", account: "Exchange", busy: true },
  { id: "d_google", title: me.email!, account: "Gmail", direct: true, busy: true },
  { id: "d_holidays", title: "US Holidays", account: "Subscribed Calendars", busy: false },
].map((c) => ({ direct: false, ...c }));

const rules: AvailabilityRule[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
  day_of_week: d,
  start_time: d === 4 ? "09:00:00" : "09:30:00",
  end_time: d === 4 ? "13:00:00" : "15:00:00",
  is_active: d < 5,
}));

/** Open windows for the next `days` days: working hours, less the bookings and events above. */
function summary(days: number) {
  const QUARTER = 15 * 60_000;
  const busy = [...bookings, ...events].map((b) => [Date.parse(b.starts_at), Date.parse(b.ends_at)]).sort((a, b) => a[0] - b[0]);
  const out = Array.from({ length: days }, (_, i) => {
    const p = wallParts(zoneTime(now, ZONE, i, 12 * 60), ZONE);
    const rule = rules[(monday + i) % 7];
    const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return +zoneTime(now, ZONE, i, h * 60 + m); };
    const windows: { start: string; end: string }[] = [];
    const end = rule.is_active ? clock(rule.end_time) : 0;
    let start = Math.max(clock(rule.start_time), Math.ceil(+now / QUARTER) * QUARTER);
    for (const [from, to] of [...busy, [end, end]]) {
      const until = Math.min(from, end);
      if (until - start >= 30 * 60_000) windows.push({ start: new Date(start).toISOString(), end: new Date(until).toISOString() });
      start = Math.max(start, to);
    }
    return { date: `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`, windows };
  });
  return { timezone: ZONE, username: "maya", days: out };
}

const billing: BillingStatus = { enabled: false, entitled: true, subscribed: false, free_meetings: 0, free_meetings_left: null };

/** Answers `path` the way the API would for Maya. Unknown GETs get an empty list. */
export function screenshotResponse(path: string, init?: RequestInit): unknown {
  const method = init?.method ?? "GET";
  if (method !== "GET") return {};
  const [route, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  switch (route) {
    case "/api/me": return me;
    case "/api/bookings": {
      const status = params.get("status");
      return status ? bookings.filter((b) => b.status === status) : bookings;
    }
    case "/api/calendars/cached-events": return events;
    case "/api/event-types": return eventTypes;
    case "/api/billing/status": return billing;
    case "/api/dashboard/stats": return { upcoming_bookings: bookings.filter((b) => b.status === "confirmed" && b.ends_at > now.toISOString()).length, total_event_types: eventTypes.length };
    case "/api/calendars": return calendars;
    case "/api/availability-rules": return rules;
    case "/api/availability/summary": return summary(Number(params.get("days")) || 7);
    case "/api/me/feed": return { url: "https://api.timeiq.app/feed/maya.ics", webcal_url: "webcal://api.timeiq.app/feed/maya.ics", obfuscate: false };
    case "/api/email-imports": return { address: "maya@in.timeiq.app", agent_address: "maya@in.timeiq.app", account_email: me.email, enabled: true, imports };
    case "/api/connect/status": return { enabled: false, status: "off", charges_enabled: false, payouts_enabled: false };
    case "/api/google/status":
    case "/api/microsoft/status": return { enabled: true };
    default: return [];
  }
}

/** The assistant's opening conversation, in the screen's Anthropic message format. */
export const screenshotAssistant = {
  history: [
    { role: "user" as const, content: "Find an hour with Sam next week" },
    {
      role: "assistant" as const,
      content: [
        {
          type: "text",
          text: "You're free for an hour at these times next week:\n\n- **Tuesday** 10:00–11:00 AM\n- **Wednesday** 1:30–2:30 PM\n- **Thursday** 10:00–11:00 AM\n\nI emailed Sam a link to pick from these times.",
        },
      ],
    },
  ],
  steps: [[{ tool: "get_free_times", ok: true }, { tool: "list_calendar_events", ok: true }, { tool: "find_time_with", ok: true }]],
};
