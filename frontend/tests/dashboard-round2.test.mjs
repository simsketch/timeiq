import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Same tiny harness as dashboard-app.test.mjs, plus React's `use` and `useSyncExternalStore`.
const require = createRequire(import.meta.url);
const { createTranslator } = require("use-intl");
const en = JSON.parse(readFileSync(new URL("../messages/en.json", import.meta.url), "utf8"));
const intl = {
  useTranslations: (namespace) => createTranslator({ locale: "en", messages: en, namespace }),
  useLocale: () => "en",
};

function load(path, overrides = {}, globals = {}) {
  const compiled = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, {
    module: compiled, exports: compiled.exports, Date, Error, Intl, URL, URLSearchParams, console, setTimeout,
    process: { env: {} },
    require(name) {
      if (name in overrides) return overrides[name];
      if (name === "next-intl") return intl;
      if (name === "@/lib/utils") return { cn: (...values) => values.filter(Boolean).join(" ") };
      if (name.startsWith("@/lib/")) return load(`${name.slice(2)}.ts`);
      if (name === "next/link") return { __esModule: true, default: "Link" };
      if (name.startsWith("@/components/") || name === "lucide-react") return new Proxy({}, { get: (_, key) => key });
      return require(name);
    },
    ...globals,
  });
  return compiled.exports;
}

function harness(path, name, props = {}, options = {}) {
  const slots = [];
  const effects = [];
  let cursor = 0;
  const slot = (make) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = make();
    return index;
  };
  const react = {
    useState(initial) {
      const index = slot(() => (typeof initial === "function" ? initial() : initial));
      return [slots[index], (value) => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
    useRef: (initial) => slots[slot(() => ({ current: initial ?? null }))],
    useMemo: (compute) => compute(),
    useCallback: (callback) => callback,
    useEffect: (effect) => { effects.push(effect); },
    useSyncExternalStore: (_subscribe, get) => get(),
    use: (value) => value,
  };
  const component = load(path, { react, ...options.modules }, options.globals)[name];
  return {
    render() { cursor = 0; return component(props); },
    async mount() {
      effects.length = 0;
      this.render();
      for (const effect of effects.splice(0)) effect();
      await settle();
    },
  };
}

const settle = () => new Promise(setImmediate);

function nodes(tree, predicate) {
  if (!tree || typeof tree !== "object") return [];
  return [
    ...(predicate(tree) ? [tree] : []),
    ...[tree.props?.children].flat(Infinity).flatMap((child) => nodes(child, predicate)),
  ];
}
const find = (tree, predicate) => nodes(tree, predicate)[0];
const text = (node) => (node == null || typeof node === "boolean" ? "" : typeof node === "object" ? [node.props?.children].flat(Infinity).map(text).join("") : String(node));
const auth = { useAuth: () => ({ getToken: async () => "test-token", userId: "u1", isLoaded: true }), useUser: () => ({ user: { firstName: "Ana" } }) };
const toaster = () => {
  const toasts = [];
  return { toasts, module: { useToast: () => ({ toast: (t) => toasts.push(t) }) } };
};
const deniedClipboard = { clipboard: { writeText: async () => { throw new Error("denied"); } } };
const weekCalendar = { useCalendarView: () => ["list", () => {}], colorFor: () => "#000", PALETTE: [], WeekCalendar: "WeekCalendar", ViewToggle: "ViewToggle" };

// ---------------------------------------------------------------------------
// All-day events
// ---------------------------------------------------------------------------

/** The dates (day of month) whose all-day row holds the event, and the popup's text after a click. */
function allDay(start, end, timezone) {
  const calendar = harness("components/week-calendar.tsx", "WeekCalendar", {
    events: [{ id: "h", title: "Holiday", start: new Date(start), end: new Date(end), allDay: true, color: "#6366f1" }],
    weekStart: new Date(2026, 10, 2), onWeekChange() {}, timezone,
  });
  const chips = nodes(calendar.render(), (node) => node.type === "button" && node.props?.title === "Holiday");
  chips[0].props.onDoubleClick();
  return { days: chips.length, popup: find(calendar.render(), (node) => node.type === "DialogDescription").props.children };
}

test("an all-day event shows on its one date when the grid is in another zone than it was saved in", () => {
  // Tuesday Nov 3 saved as New York midnights (Google, ICS), seen from Tokyo.
  const east = allDay("2026-11-03T05:00:00Z", "2026-11-04T05:00:00Z", "Asia/Tokyo");
  assert.equal(east.days, 1);
  assert.match(east.popup, /Tuesday, November 3, 2026/);
  // The same date saved as Tokyo midnights, seen from New York.
  const west = allDay("2026-11-02T15:00:00Z", "2026-11-03T15:00:00Z", "America/New_York");
  assert.equal(west.days, 1);
  assert.match(west.popup, /Tuesday, November 3, 2026/);
  // Outlook's all-day events arrive as UTC midnights.
  const outlook = allDay("2026-11-03T00:00:00Z", "2026-11-04T00:00:00Z", "America/New_York");
  assert.equal(outlook.days, 1);
  assert.match(outlook.popup, /Tuesday, November 3, 2026/);
  // Zones at the far ends of the map keep their own dates when the grid is in the zone they were saved in.
  assert.match(allDay("2026-11-03T11:00:00Z", "2026-11-04T11:00:00Z", "Pacific/Pago_Pago").popup, /Tuesday, November 3, 2026/);
  assert.match(allDay("2026-11-02T10:00:00Z", "2026-11-03T10:00:00Z", "Pacific/Kiritimati").popup, /Tuesday, November 3, 2026/);
  // Two days stay two days.
  assert.equal(allDay("2026-11-03T05:00:00Z", "2026-11-05T05:00:00Z", "Europe/London").days, 2);
});

// ---------------------------------------------------------------------------
// Assistant
// ---------------------------------------------------------------------------

test("typing instead of pressing Confirm keeps each reply's tool chips on its own reply", async () => {
  const card = { role: "assistant", content: [{ type: "text", text: "I’ll book “Lunch”." }, { type: "tool_use", id: "t1", name: "book_meeting", input: { title: "Lunch" } }] };
  const held = [{ role: "user", content: "Book lunch with Sam" }, card];
  const replies = [
    // The server answers the held call as cancelled, then replies to what was typed.
    { messages: [...held, { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "cancelled" }] },
      { role: "user", content: "What’s on tomorrow?" }, { role: "assistant", content: [{ type: "text", text: "Two calls." }] }],
    steps: [{ tool: "list_calendar_events", ok: true }] },
  ];
  replies.push({ messages: [...replies[0].messages, { role: "user", content: "And my bookings?" }, { role: "assistant", content: [{ type: "text", text: "One." }] }],
    steps: [{ tool: "list_bookings", ok: true }] });
  const chat = harness("components/dashboard/assistant-chat.tsx", "AssistantChat", {}, {
    modules: { "@clerk/nextjs": auth, "@/lib/api": { apiFetch: async () => replies.shift() } },
    globals: {
      sessionStorage: { getItem: () => JSON.stringify({ userId: "u1", id: "c1", history: held, steps: [[{ tool: "get_free_times", ok: true }]] }), setItem() {} },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    },
  });
  const say = async (message) => {
    find(chat.render(), (node) => node.type === "textarea").props.onChange({ target: { value: message } });
    find(chat.render(), (node) => node.type === "form").props.onSubmit({ preventDefault() {} });
    await settle();
  };
  const lastChips = () => Array.from(nodes(chat.render(), (node) => node.type === "div" && node.props.className === "mb-2 flex flex-wrap gap-1.5").at(-1).props.children, text);

  await say("What’s on tomorrow?");
  assert.ok(lastChips().includes(en.assistant.steps.list_calendar_events), "the reply shows the tool it used");
  await say("And my bookings?");
  assert.deepEqual(lastChips(), [en.assistant.steps.list_bookings]);
});

test("a long chat the server trimmed keeps each reply's tool chips", async () => {
  const turn = (n) => [{ role: "user", content: `Question ${n}` }, { role: "assistant", content: [{ type: "text", text: `Answer ${n}` }] }];
  const chat = harness("components/dashboard/assistant-chat.tsx", "AssistantChat", {}, {
    // The first turn no longer fits, so the reply's history starts at the second.
    modules: { "@clerk/nextjs": auth, "@/lib/api": { apiFetch: async () => ({ messages: [...turn(2), ...turn(3)], steps: [{ tool: "list_bookings", ok: true }] }) } },
    globals: {
      sessionStorage: { getItem: () => JSON.stringify({ userId: "u1", id: "c1", history: [...turn(1), ...turn(2)],
        steps: [[{ tool: "get_profile", ok: true }], [{ tool: "get_free_times", ok: true }]] }), setItem() {} },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    },
  });
  find(chat.render(), (node) => node.type === "textarea").props.onChange({ target: { value: "Question 3" } });
  find(chat.render(), (node) => node.type === "form").props.onSubmit({ preventDefault() {} });
  await settle();
  const chips = nodes(chat.render(), (node) => node.type === "div" && node.props.className === "mb-2 flex flex-wrap gap-1.5").map((node) => text(node));
  assert.deepEqual(chips, [en.assistant.steps.get_free_times, en.assistant.steps.list_bookings]);
});

test("every tool the assistant can use has a label for its chip", () => {
  const server = readFileSync(new URL("../../backend/app/mcp_server.py", import.meta.url), "utf8");
  const tools = [...server.matchAll(/@mcp\.tool\([^)]*\)\s+async def (\w+)/g)].map((m) => m[1]);
  assert.ok(tools.length > 20);
  assert.deepEqual(tools.filter((tool) => !(tool in en.assistant.steps)), []);
});

// ---------------------------------------------------------------------------
// Copy buttons and failed loads
// ---------------------------------------------------------------------------

function dashboard(apiFetch, toast) {
  return harness("app/[locale]/(dashboard)/dashboard/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": auth, "next/navigation": { useRouter: () => ({ push() {} }) },
      "@/components/ui/use-toast": toast.module, "@/components/week-calendar": weekCalendar, "@/lib/api": { apiFetch },
    },
    globals: { window: { location: { origin: "https://timeiq.app" } }, navigator: deniedClipboard },
  });
}

test("the dashboard says so when the booking link can't be copied", async () => {
  const toast = toaster();
  const page = dashboard(async (path) => (path === "/api/me" ? { username: "ana", name: "Ana", email: "a@x.com" }
    : path === "/api/dashboard/stats" ? { upcoming_bookings: 0, total_event_types: 1 } : path === "/api/dashboard/money" ? null : []), toast);
  await page.mount();
  const copy = find(page.render(), (node) => node.type === "Button" && text(node).includes(en.common.copy));
  await copy.props.onClick();
  assert.equal(toast.toasts.length, 1);
  assert.equal(toast.toasts[0].title, en.common.copyFailed);
  assert.equal(toast.toasts[0].variant, "destructive");
});

test("a dashboard that fails to load says so", async () => {
  const toast = toaster();
  const page = dashboard(async () => { throw new Error("Network down"); }, toast);
  const quiet = console.error;
  console.error = () => {};
  try { await page.mount(); } finally { console.error = quiet; }
  assert.deepEqual(toast.toasts.map((t) => [t.title, t.description]), [[en.home.loadFailed, "Network down"]]);
});

test("a Calendars page that fails to load says so and leaves the banner's list alone", async () => {
  const toast = toaster();
  const sent = [];
  const page = harness("app/[locale]/(dashboard)/calendars/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": auth, "@vercel/analytics": { track() {} },
      "@/components/ui/use-toast": toast.module, "@/components/week-calendar": weekCalendar,
      "@/components/dashboard/calendar-health-banner": { CALENDARS_LOADED_EVENT: "loaded", FIX_CALENDAR_EVENT: "fix" },
      "@/lib/api": { apiFetch: async () => { throw new Error("Network down"); } },
    },
    globals: {
      window: { location: { search: "", pathname: "/calendars" }, addEventListener() {}, removeEventListener() {}, dispatchEvent: (e) => sent.push(e), history: { replaceState() {} } },
      CustomEvent: class { constructor(type) { this.type = type; } }, queueMicrotask,
    },
  });
  const quiet = console.error;
  console.error = () => {};
  try { await page.mount(); } finally { console.error = quiet; }
  assert.deepEqual(toast.toasts.map((t) => [t.title, t.description]), [[en.calendars.toast.loadFailed, "Network down"]]);
  assert.deepEqual(sent, []);
  // The setup banner still shows for a list with no calendars.
  assert.ok(find(page.render(), (node) => node.props?.role === "status"));
});

test("a new API token that can't be copied says so", async () => {
  const toast = toaster();
  const card = harness("components/api-tokens-card.tsx", "ApiTokensCard", {}, {
    modules: { "@clerk/nextjs": auth, "@/components/ui/use-toast": toast.module, "@/lib/api": { apiFetch: async () => [] } },
    globals: { navigator: deniedClipboard },
  });
  await find(card.render(), (node) => node.props?.["aria-label"] === en.apiTokens.copyConnector).props.onClick();
  assert.equal(toast.toasts[0]?.title, en.common.copyFailed);
});

test("share availability: a failed copy says so, and its zone controls have names", async () => {
  const toast = toaster();
  const summary = { username: "ana", timezone: "America/New_York", days: [{ date: "2026-11-03", windows: [{ start: "2026-11-03T14:00:00Z", end: "2026-11-03T15:00:00Z" }] }] };
  const share = harness("components/share-availability.tsx", "ShareAvailability", {}, {
    modules: { "@clerk/nextjs": auth, "@/components/ui/use-toast": toast.module, "@/lib/api": { apiFetch: async () => summary, errorMessage: String } },
    globals: { navigator: deniedClipboard, window: { location: { origin: "https://timeiq.app" } }, localStorage: { getItem: () => null, setItem() {} } },
  });
  find(share.render(), (node) => node.type === "Dialog").props.onOpenChange(true);
  await share.mount();
  const tree = share.render();
  await find(tree, (node) => node.type === "Button" && text(node).includes(en.availability.share.copyText)).props.onClick();
  assert.equal(toast.toasts[0]?.title, en.common.copyFailed);
  const unnamed = nodes(tree, (node) => (node.type === "input" || node.type === "textarea" || (node.type === "Button" && !text(node).trim())) && !node.props["aria-label"]);
  // The two date inputs sit inside their own <label>; nothing else may be nameless.
  assert.deepEqual(unnamed.map((node) => node.props.placeholder ?? node.type), []);
});

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

test("availability names its time pickers and stops a backwards range before the server does", async () => {
  const toast = toaster();
  const saved = [0, 1, 2, 3, 4].map((day) => ({ id: `r${day}`, day_of_week: day, start_time: "09:00:00", end_time: "17:00:00", is_active: true }));
  let puts = 0;
  const page = harness("app/[locale]/(dashboard)/availability/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": auth, "@/components/ui/use-toast": toast.module,
      "@/lib/api": { apiFetch: async (_path, init) => { if (init?.method === "PUT") puts++; return saved; } },
    },
  });
  await page.mount();
  const names = nodes(page.render(), (node) => node.type === "SelectTrigger").map((node) => node.props["aria-label"]);
  assert.deepEqual(names.slice(0, 2), ["Monday, start time", "Monday, end time"]);
  assert.ok(names.every(Boolean));

  // Monday ends before it starts.
  nodes(page.render(), (node) => node.type === "Select")[1].props.onValueChange("08:00:00");
  find(page.render(), (node) => node.type === "Button" && node.props.children === en.availability.save).props.onClick();
  await settle();
  assert.equal(puts, 0);
  assert.equal(toast.toasts[0].description, "Monday: the end time must be after the start time.");
});

// ---------------------------------------------------------------------------
// Meetings
// ---------------------------------------------------------------------------

const meetingsModules = (apiFetch, toast) => ({
  "@clerk/nextjs": auth, "@/components/ui/use-toast": toast.module, "@/lib/api": { apiFetch },
  "next/navigation": { useRouter: () => ({ push() {} }), useParams: () => ({ id: "m1" }) },
  "@/components/clients/email-chips": { EmailChips: "EmailChips", splitEmails: (raw) => raw.split(/[,;\s]+/).filter(Boolean) },
});

test("a meetings list that fails to load says so, and its length picker has a name", async () => {
  const toast = toaster();
  const page = harness("app/[locale]/(dashboard)/meetings/page.tsx", "default", {}, {
    modules: meetingsModules(async () => { throw new Error("Network down"); }, toast),
  });
  await page.mount();
  assert.deepEqual(toast.toasts.map((t) => [t.title, t.description]), [[en.meetings.loadFailed, "Network down"]]);
  const tree = page.render();
  const length = find(tree, (node) => node.type === "SelectTrigger");
  assert.ok(length.props.id && find(tree, (node) => node.type === "Label" && node.props.htmlFor === length.props.id));
});

test("cancelling a time that was only accepted by email doesn't claim invites were withdrawn", async () => {
  const toast = toaster();
  const meeting = { id: "m1", title: "Sync", status: "booked", source: "accepted", duration_minutes: 30, starts_at: "2026-11-03T15:00:00Z",
    location: null, note: null, timezone: "UTC", participants: [], slots: [] };
  const asked = [];
  const page = harness("app/[locale]/(dashboard)/meetings/[id]/page.tsx", "default", {}, {
    modules: meetingsModules(async (_path, init) => (init?.method === "POST" ? { ...meeting, status: "cancelled" } : meeting), toast),
    globals: { confirm: (question) => { asked.push(question); return true; } },
  });
  await page.mount();
  find(page.render(), (node) => node.type === "Button" && text(node).includes(en.meetings.detail.cancel)).props.onClick();
  await settle();
  assert.deepEqual(asked, [en.meetings.detail.confirmCancel]);
  assert.equal(toast.toasts[0].title, en.meetings.detail.meetingCancelled);
});

// ---------------------------------------------------------------------------
// Invoices and clients
// ---------------------------------------------------------------------------

test("typing a paid date saves the finished date once, not every date on the way", async () => {
  const invoice = { id: "i1", number: "INV-1", status: "paid", client_id: "c1", client_name: "Acme", client_billing_email: "a@x.com", currency: "USD",
    issue_date: "2026-10-01", due_date: "2026-10-31", period_start: "2026-09-01", period_end: "2026-09-30", paid_at: "2026-11-01T12:00:00Z",
    sender_name: "Ana", notes: null, public_token: "t", show_weekly_breakdown: true, hourly_rate: "100.00", subtotal: "100.00", lines: [] };
  const posts = [];
  const page = harness("app/[locale]/(dashboard)/invoices/[id]/page.tsx", "default", { params: { id: "i1" } }, {
    modules: {
      "@clerk/nextjs": { ...auth, useUser: () => ({ user: null }) }, "next/navigation": { useRouter: () => ({ push() {} }) },
      "@/components/ui/use-toast": toaster().module,
      "@/lib/api": { apiFetch: async (_path, init) => { if (init?.method === "POST") posts.push(JSON.parse(init.body)); return invoice; } },
    },
  });
  await page.mount();
  const field = () => find(page.render(), (node) => node.props?.id === "paid-on");
  // A browser reports each date the field passes through: the 1st on the way to the 15th.
  field().props.onChange({ target: { value: "2026-11-01" } });
  field().props.onChange({ target: { value: "2026-11-15" } });
  await settle();
  assert.deepEqual(posts, []);
  assert.equal(field().props.value, "2026-11-15");
  field().props.onBlur();
  await settle();
  assert.deepEqual(posts, [{ paid_on: "2026-11-15" }]);
});

test("invoice forms label their fields", async () => {
  const list = harness("app/[locale]/(dashboard)/invoices/page.tsx", "default", {}, {
    modules: { "@clerk/nextjs": auth, "next/navigation": { useRouter: () => ({ push() {} }) }, "@/components/ui/use-toast": toaster().module, "@/lib/api": { apiFetch: async () => [] } },
  });
  await list.mount();
  const tree = list.render();
  const labelled = new Set(nodes(tree, (node) => node.type === "Label").map((node) => node.props.htmlFor));
  const fields = nodes(tree, (node) => node.type === "Input" || node.type === "SelectTrigger");
  assert.equal(fields.length, 3);
  assert.ok(fields.every((node) => node.props.id && labelled.has(node.props.id)));
});

test("hours follow the language's decimal mark, like the money beside them", () => {
  const { fmtHours } = load("lib/invoicing.ts");
  assert.equal(fmtHours("12.5", "de"), "12,50h");
  assert.equal(fmtHours("12.5"), "12.50h");
});
