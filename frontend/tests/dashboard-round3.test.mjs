import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Bugs found by using the signed-in site in a browser. Same tiny harness as dashboard-round2.test.mjs.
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
const pages = "app/[locale]/(dashboard)";
const failure = (status) => Object.assign(new Error("Nope"), { status });
const byText = (type, label) => (node) => node.type === type && text(node).includes(label);
const submit = { preventDefault() {} };

function modules(apiFetch, toast = toaster(), extra = {}) {
  return {
    "@clerk/nextjs": auth, "@vercel/analytics": { track() {} },
    "next/navigation": { useParams: () => ({ id: "m1" }), useRouter: () => ({ push() {}, replace() {} }) },
    "@/components/ui/use-toast": toast.module, "@/lib/api": { apiFetch }, ...extra,
  };
}

// ---------------------------------------------------------------------------
// Bookings and calendars
// ---------------------------------------------------------------------------

test("a booking picked on the calendar is shown and moved in the calendar's zone", async () => {
  const start = new Date(Date.now() + 5 * 86_400_000);
  start.setUTCHours(9, 0, 0, 0);
  const day = start.toISOString().slice(0, 10);
  const booking = { id: "b1", title: null, visitor_name: "Ada", visitor_email: "ada@x.com", starts_at: start.toISOString(), ends_at: new Date(+start + 1_800_000).toISOString(),
    status: "confirmed", event_type_id: "e1", price_cents: null, currency: "usd" };
  const moves = [];
  const page = harness(`${pages}/bookings/page.tsx`, "default", {}, {
    modules: modules(async (path, init) => {
      if (init?.method === "POST") { moves.push(JSON.parse(init.body).starts_at); return booking; }
      return path.includes("status=confirmed") ? [booking] : [];
    }, toaster(), { "@/components/bookings/new-booking-dialog": { NewBookingDialog: "NewBookingDialog", nextHalfHour: () => new Date() },
      "@/components/week-calendar": { useCalendarView: () => ["calendar", () => {}], colorFor: () => "#000", WeekCalendar: "WeekCalendar", ViewToggle: "ViewToggle" } }),
    globals: { window: { location: { search: "?booking=b1" } } },
  });
  await page.mount();
  // Kolkata has no daylight saving and is nobody's CI zone: 09:00 UTC is 14:30 there.
  find(page.render(), (node) => node.type === "WeekCalendar").props.onRangeChange(start, start, "Asia/Kolkata");
  const card = () => { const node = find(page.render(), (n) => n.type?.name === "BookingCard"); return node.type(node.props); };
  assert.equal(find(card(), (node) => node.props?.type === "datetime-local").props.value, `${day}T14:30`);
  assert.match(text(card()), /2:30\sPM to 3:00\sPM · Asia\/Kolkata/);
  find(card(), (node) => node.props?.type === "datetime-local").props.onChange({ target: { value: `${day}T16:00` } });
  await find(card(), (node) => node.type === "form").props.onSubmit(submit);
  assert.deepEqual(moves, [`${day}T10:30:00.000Z`]);
});

test("\u201cFix it\u201d from another page opens the calendar's repair once the address has changed", async () => {
  const location = { search: "", pathname: "/calendars" };
  const page = harness(`${pages}/calendars/page.tsx`, "default", {}, {
    modules: modules(async (path) => (path === "/api/calendars" ? [{ id: "c1", name: "Team", type: "ics_url", sync_status: "broken", last_synced_at: null }] : []), toaster(), {
      "@/components/week-calendar": { useCalendarView: () => ["list", () => {}], colorFor: () => "#000", PALETTE: [], WeekCalendar: "WeekCalendar", ViewToggle: "ViewToggle" },
      "@/components/dashboard/calendar-health-banner": { CALENDARS_LOADED_EVENT: "loaded", FIX_CALENDAR_EVENT: "fix" },
    }),
    globals: {
      window: { location, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, history: { replaceState(_s, _t, url) { location.search = url.split("?")[1] ?? ""; } } },
      document: { getElementById: () => null }, CustomEvent: class {}, queueMicrotask,
    },
  });
  page.render(); // a client navigation renders the page before the address bar changes
  location.search = "?fix=c1";
  await page.mount();
  await page.mount();
  assert.ok(find(page.render(), (node) => node.props?.placeholder === en.calendars.newLinkPlaceholder));
  assert.equal(location.search, "");
});

test("a subscription link that can't be copied says so", async () => {
  const toast = toaster();
  const card = harness("components/calendar-subscription-card.tsx", "CalendarSubscriptionCard", {}, {
    modules: modules(async () => ({ url: "https://x/feed.ics", webcal_url: "webcal://x/feed.ics", obfuscate: false }), toast),
    globals: { navigator: { clipboard: { writeText: async () => { throw new Error("denied"); } } } },
  });
  await card.mount();
  await find(card.render(), (node) => node.props?.["aria-label"] === en.calendars.subscription.copyLinkLabel).props.onClick();
  assert.deepEqual(toast.toasts.map((t) => t.title), [en.common.copyFailed]);
});

// ---------------------------------------------------------------------------
// Event types, availability, settings
// ---------------------------------------------------------------------------

test("a second click on Create while the first is saving makes one event type", async () => {
  let release;
  const posts = [];
  const page = harness(`${pages}/event-types/page.tsx`, "default", {}, {
    modules: modules((path, init) => (init?.method === "POST" ? (posts.push(path), new Promise((done) => { release = done; })) : Promise.resolve([])), toaster(), {
      "@/components/booking-extras-fields": load("components/booking-extras-fields.tsx"),
    }),
  });
  await page.mount();
  const form = () => find(page.render(), (node) => node.type === "form");
  form().props.onSubmit(submit);
  await settle();
  form().props.onSubmit(submit);
  await settle();
  assert.equal(posts.length, 1);
  assert.equal(find(form(), (node) => node.type === "Button" && node.props.type === "submit").props.disabled, true);
  release({});
  await settle();
  assert.equal(find(form(), (node) => node.type === "Button" && node.props.type === "submit").props.disabled, false);
});

test("lengths, notice and hours set in the app show on the web instead of a blank picker", async () => {
  const { withCurrent, BookingExtrasFields } = load("components/booking-extras-fields.tsx");
  assert.deepEqual([...withCurrent([15, 30, 45], 25)], [15, 25, 30, 45]);
  assert.deepEqual([...withCurrent([15, 30, 45], 30)], [15, 30, 45]);
  const values = (tree) => nodes(tree, (node) => node.type === "SelectItem").map((node) => node.props.value);
  const extras = values(BookingExtrasFields({ value: { min_notice_minutes: 90, max_days_ahead: 45, reminder_minutes: [], remind_host: false }, onChange() {} }));
  assert.ok(extras.includes("90") && extras.includes("45"));

  const page = harness(`${pages}/availability/page.tsx`, "default", {}, {
    modules: modules(async () => [{ day_of_week: 0, start_time: "08:15:00", end_time: "17:45:00", is_active: true }]),
  });
  await page.mount();
  const [start, end] = nodes(page.render(), (node) => node.type === "Select");
  assert.ok(values(start).includes(start.props.value));
  assert.ok(values(end).includes(end.props.value));
  assert.equal(values(start).length, 49);
});

test("an account without a name gets an empty name field", async () => {
  const page = harness(`${pages}/settings/page.tsx`, "default", {}, {
    modules: modules(async () => ({ name: null, timezone: "UTC", weekly_hours_target: 40, weekly_summary_enabled: true }), toaster(), {
      "@clerk/nextjs": { ...auth, useClerk: () => ({ signOut() {} }) }, "@/lib/billing": { fetchBillingStatus: async () => null },
    }),
    globals: { window: { location: { search: "" } } },
  });
  await page.mount();
  assert.equal(find(page.render(), (node) => node.props?.id === "name").props.value, "");
});

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const listView = { useCalendarView: () => ["list", () => {}], colorFor: () => "#000", PALETTE: [], WeekCalendar: "WeekCalendar", ViewToggle: "ViewToggle" };
const emptyApi = async (path) => (path.startsWith("/api/dashboard/stats") ? { upcoming_bookings: 0, total_event_types: 0 } : path === "/api/me" ? { username: "ana" } : path.startsWith("/api/dashboard/money") ? null : []);
const listPage = (path, api) => harness(`${pages}/${path}/page.tsx`, "default", {}, {
  modules: modules((...args) => api.fetch(...args), toaster(), {
    "@/components/week-calendar": listView,
    "@/components/dashboard/calendar-health-banner": { CALENDARS_LOADED_EVENT: "loaded", FIX_CALENDAR_EVENT: "fix" },
    "@/components/bookings/new-booking-dialog": { NewBookingDialog: "NewBookingDialog", nextHalfHour: () => new Date() },
    "@/components/booking-extras-fields": { ...load("components/booking-extras-fields.tsx"), BookingExtrasFields: "BookingExtrasFields" },
  }),
  globals: {
    window: { location: { search: "", pathname: "/" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, history: { replaceState() {} } },
    CustomEvent: class {}, queueMicrotask,
  },
});

for (const [path, empty] of [
  ["bookings", en.bookings.noUpcoming], ["invoices", en.invoices.empty], ["clients", en.clients.empty], ["meetings", en.meetings.emptyTitle],
  ["event-types", en.eventTypes.empty], ["calendars", en.calendars.noneConnected], ["time", en.time.noClients], ["dashboard", en.home.noUpcoming],
]) {
  test(`${path}: a list that didn't load offers another try and never reads as empty`, async () => {
    const api = { fetch: async () => { throw new Error("Network down"); } };
    const page = listPage(path, api);
    const quiet = console.error;
    console.error = () => {};
    try { await page.mount(); } finally { console.error = quiet; }
    const failed = find(page.render(), (node) => node.type === "LoadFailed");
    assert.ok(failed?.props.message);
    assert.ok(!text(page.render()).includes(empty));
    // Once it loads, an empty list says it is empty.
    api.fetch = emptyApi;
    await failed.props.onRetry();
    assert.ok(!find(page.render(), (node) => node.type === "LoadFailed"));
    assert.ok(text(page.render()).includes(empty));
  });
}

test("a moved booking's old time is not listed as cancelled", async () => {
  const at = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const booking = (id, status, fields = {}) => ({ id, status, visitor_name: id, visitor_email: "a@x.com", starts_at: at(24), ends_at: at(25), event_type_id: "e", price_cents: null, currency: "usd", ...fields });
  const rows = { confirmed: [booking("new", "confirmed", { rescheduled_from_id: "between" })],
    cancelled: [booking("old", "cancelled"), booking("between", "cancelled", { rescheduled_from_id: "old" }), booking("dropped", "cancelled")] };
  const page = listPage("bookings", { fetch: async (path) => rows[path.split("status=")[1]] ?? [] });
  await page.mount();
  const tab = find(page.render(), (node) => node.type === "TabsContent" && node.props.value === "cancelled");
  assert.deepEqual(nodes(tab, (node) => node.type?.name === "BookingCard").map((node) => node.props.booking.id), ["dropped"]);
  assert.ok(text(page.render()).includes("Cancelled (1)"));
});

test("a guest's suggested time is shown beside their answer", async () => {
  const start = new Date(Date.now() + 86_400_000);
  const booking = { id: "b1", status: "confirmed", visitor_name: "Ada", visitor_email: "Ada@x.com", starts_at: start.toISOString(), ends_at: start.toISOString(), event_type_id: "e",
    price_cents: null, currency: "usd", guest_responses: { "ada@x.com": "tentative" }, proposed_times: { "ada@x.com": "2027-01-06T19:00:00Z" } };
  const page = listPage("bookings", { fetch: async (path) => (path.includes("confirmed") ? [booking] : []) });
  await page.mount();
  const node = find(page.render(), (n) => n.type?.name === "BookingCard");
  assert.match(text(node.type({ ...node.props, zone: "UTC" })), /MaybeSuggested Wed, Jan 6, 7:00\sPM/);
});

// ---------------------------------------------------------------------------
// Group meetings
// ---------------------------------------------------------------------------

test("only a missing meeting or invoice is called missing; an outage offers another try", async () => {
  for (const [path, props, missing, failed] of [
    ["meetings/[id]", {}, en.meetings.detail.notFound, en.meetings.loadFailed],
    ["invoices/[id]", { params: { id: "i1" } }, en.invoices.detail.notFound, en.invoices.detail.loadFailed],
  ]) {
    for (const [status, expected] of [[404, missing], [500, failed]]) {
      const page = harness(`${pages}/${path}/page.tsx`, "default", props, { modules: modules(async () => { throw failure(status); }) });
      await page.mount();
      const tree = page.render();
      assert.ok(text(tree).includes(expected), `${path} ${status}`);
      assert.equal(Boolean(find(tree, byText("Button", en.common.retry))), status === 500);
    }
  }
});

test("a typo in the invite list is named before anything is sent", async () => {
  const calls = [];
  const page = harness(`${pages}/meetings/page.tsx`, "default", {}, {
    modules: modules(async (path, init) => { calls.push(init?.method ?? "GET"); return []; }, toaster(), {
      "@/components/clients/email-chips": load("components/clients/email-chips.tsx"),
    }),
  });
  await page.mount();
  find(page.render(), (node) => node.props?.id === "gm-title").props.onChange({ target: { value: "Kickoff" } });
  find(page.render(), (node) => node.props?.id === "gm-people").props.onChange("ann@example.com, bob");
  await find(page.render(), byText("Button", en.meetings.sendInvites)).props.onClick();
  assert.ok(text(page.render()).includes("bob isn't an email address."));
  assert.ok(!calls.includes("POST"));
});

test("deleting a meeting asks first", async () => {
  const calls = [];
  const meeting = { id: "m1", title: "Sync", status: "open", source: "app", duration_minutes: 30, starts_at: null, location: null, note: null, participants: [], slots: [] };
  const page = harness(`${pages}/meetings/[id]/page.tsx`, "default", {}, {
    modules: modules(async (_path, init) => { calls.push(init?.method ?? "GET"); return meeting; }), globals: { confirm: () => false },
  });
  await page.mount();
  await find(page.render(), (node) => node.props?.["aria-label"] === en.meetings.detail.delete).props.onClick();
  assert.ok(!calls.includes("DELETE"));
});

// ---------------------------------------------------------------------------
// Timesheet and invoices
// ---------------------------------------------------------------------------

test("the timesheet takes a decimal comma and never totals to 60 minutes", async () => {
  const day = new Date();
  const today = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  const entries = ["0.70", "0.10", "0.20"].map((hours, i) => ({ id: `e${i}`, client_id: "c1", client_name: "Acme", description: `Task ${i}`, entry_date: today, hours, invoice_id: null }));
  const posts = [];
  const page = harness(`${pages}/time/page.tsx`, "default", {}, {
    modules: modules(async (path, init) => {
      if (init?.method) { posts.push(JSON.parse(init.body)); return {}; }
      return path.startsWith("/api/time-entries?") ? entries : path === "/api/clients" ? [{ id: "c1", name: "Acme" }] : [];
    }),
  });
  await page.mount();
  const total = text(find(page.render(), (node) => node.type === "tfoot"));
  assert.match(total, /1h/);
  assert.doesNotMatch(total, /60m/);
  const cells = nodes(page.render(), (node) => node.type?.name === "HourCell");
  cells.find((cell) => cell.props.value === 0.7).props.onCommit("2,5");
  await settle();
  assert.deepEqual(posts, [{ hours: "2.50" }]);
});

const invoice = { id: "i1", number: "INV-1", status: "draft", client_id: "c1", client_name: "Acme", client_billing_email: "a@x.com", currency: "USD",
  issue_date: "2026-10-01", due_date: "2026-10-31", period_start: "2026-09-01", period_end: "2026-09-30", paid_at: null,
  sender_name: "Ana", notes: "Thanks", public_token: "t", show_weekly_breakdown: true, hourly_rate: "100.00", subtotal: "100.00", lines: [] };

test("a draft's typed notes survive other changes and go out with Send", async () => {
  const server = { ...invoice };
  const calls = [];
  const page = harness(`${pages}/invoices/[id]/page.tsx`, "default", { params: { id: "i1" } }, {
    modules: modules(async (path, init) => {
      const body = init?.body && JSON.parse(init.body);
      if (init?.method) calls.push([init.method, path.replace("/api/invoices/i1", ""), body?.notes]);
      if (init?.method === "PATCH") Object.assign(server, body);
      return path.includes("preview") ? { entry_count: 0 } : { ...server };
    }),
  });
  await page.mount();
  const notes = () => find(page.render(), (node) => node.props?.id === "invoice-notes");
  notes().props.onChange({ target: { value: "Pay by Friday" } });
  find(page.render(), (node) => node.props?.id === "weekly-toggle").props.onCheckedChange(false);
  await settle();
  assert.equal(notes().props.value, "Pay by Friday");
  find(page.render(), byText("Button", en.invoices.detail.send)).props.onClick();
  await find(page.render(), (node) => node.type === "SendDialog").props.onConfirm(["a@x.com"], true, "Ana", false);
  assert.deepEqual(calls.slice(1), [["PATCH", "", "Pay by Friday"], ["POST", "/send", undefined]]);
});

test("deleting a draft doesn't then report that the invoice can't be loaded", async () => {
  const toast = toaster();
  let gone = false;
  const page = harness(`${pages}/invoices/[id]/page.tsx`, "default", { params: { id: "i1" } }, {
    modules: modules(async (path, init) => {
      if (init?.method === "DELETE") { gone = true; return undefined; }
      if (gone) throw failure(404);
      return path.includes("preview") ? { entry_count: 0 } : invoice;
    }, toast),
    globals: { confirm: () => true },
  });
  await page.mount();
  await find(page.render(), byText("Button", en.common.delete)).props.onClick();
  await settle();
  assert.deepEqual(toast.toasts.map((t) => t.title), [en.invoices.detail.deleted]);
});

test("every invoice in the list is a link the keyboard can reach", async () => {
  const page = harness(`${pages}/invoices/page.tsx`, "default", {}, { modules: modules(async (path) => (path === "/api/invoices" ? [invoice] : [])) });
  await page.mount();
  assert.equal(find(page.render(), (node) => node.type === "Link").props.href, "/invoices/i1");
});

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

test("the page keeps its place when the billing check returns", async () => {
  const layout = load(`${pages}/layout.tsx`, {
    "@clerk/nextjs/server": { auth: async () => ({ userId: "u1" }) }, "@clerk/nextjs": { UserButton: "UserButton" }, "next/navigation": { redirect() {} },
    "next-intl": { NextIntlClientProvider: "NextIntlClientProvider" }, "next-intl/server": { getMessages: async () => ({}) },
    "@/i18n/clerk-provider": { LocalizedClerkProvider: "LocalizedClerkProvider" }, "@/components/landing/bw/bw.css": {},
  }).default;
  // The gate shows its page first alone, then after a notice; only a key keeps React from starting the page over.
  const gate = find(await layout({ children: "page" }), (node) => node.type === "SubscriptionGate");
  const page = [gate.props.children].flat().find((child) => [child?.props?.children].flat().includes("page"));
  assert.equal(page?.key, "page");
  // The calendar check runs only for people the gate lets in; outside it, a 402 sends them to pricing first.
  assert.equal([page.props.children].flat().some((child) => /CalendarHealthBanner/.test(child?.type?.name ?? child?.type)), true);
});

test("a request made before the session is ready doesn't use up the sync that sets a new account's time zone", async () => {
  const calls = [];
  const { apiFetch } = load("lib/api.ts", {}, { fetch: async (url, init) => { calls.push([url.split("?")[0], init.headers.Authorization]); return { ok: true, status: 200, json: async () => ({}) }; } });
  await apiFetch("/api/calendars", { headers: { Authorization: "Bearer null" } });
  assert.ok(!calls.some(([url]) => url === "/api/me/sync"));
  await apiFetch("/api/me", { headers: { Authorization: "Bearer real" } });
  assert.deepEqual(calls.filter(([url]) => url === "/api/me/sync"), [["/api/me/sync", "Bearer real"]]);
});
