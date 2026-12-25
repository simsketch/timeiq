import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import { addWeeks, format, startOfWeek } from "date-fns";
import ts from "typescript";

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
    // ES2022 so spreading a Map iterator works as it does in the browser build.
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

/** Renders a component with a tiny React: state and refs last across renders, effects run on mount(). */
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
  };
  const component = load(path, { react, ...options.modules }, options.globals)[name];
  return {
    render() { cursor = 0; return component(props); },
    /** Render, then run that render's effects and let their requests settle. */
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
const auth = { useAuth: () => ({ getToken: async () => "test-token" }) };
const quietToast = { useToast: () => ({ toast() {} }) };

test("an event's popup shows its time in the zone the calendar grid is in", () => {
  // 11 AM Tuesday in Tokyo; Monday evening in New York and 2 AM in UTC.
  const calendar = harness("components/week-calendar.tsx", "WeekCalendar", {
    events: [{ id: "call", title: "Call", start: new Date("2026-11-03T02:00:00Z"), end: new Date("2026-11-03T03:00:00Z"), color: "#6366f1" }],
    weekStart: new Date(2026, 10, 2), onWeekChange() {}, timezone: "Asia/Tokyo",
  });
  const block = find(calendar.render(), (node) => node.type === "button" && node.props?.title?.startsWith("Call ·"));
  assert.match(block.props.title, /11:00/);
  block.props.onClick({ stopPropagation() {} });
  const when = find(calendar.render(), (node) => node.type === "DialogDescription").props.children;
  assert.match(when, /Tuesday, November 3, 2026/);
  assert.match(when, /11:00/);
});

test("settings offers every time zone, and the saved one whatever name it goes by", async () => {
  const settings = harness("app/[locale]/(dashboard)/settings/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": { ...auth, useUser: () => ({ user: null }), useClerk: () => ({ signOut() {} }) },
      "next/navigation": { useRouter: () => ({ replace() {} }) },
      "@/components/ui/use-toast": quietToast,
      "@/lib/api": { apiFetch: async () => ({ name: "Ana", timezone: "US/Eastern", weekly_hours_target: 40, weekly_summary_enabled: true }) },
      "@/lib/billing": { fetchBillingStatus: async () => null, openPortal: async () => "" },
    },
    globals: { window: { location: { search: "" } } },
  });
  await settings.mount();
  const tree = settings.render();
  assert.equal(find(tree, (node) => node.type === "select").props.value, "US/Eastern");
  const offered = nodes(tree, (node) => node.type === "option").map((node) => node.props.value);
  assert.equal(offered[0], "US/Eastern", "the saved zone is one of the options, so the field is not blank");
  for (const zone of ["America/New_York", "Europe/Amsterdam", "Asia/Karachi", "America/Sao_Paulo", "Pacific/Kiritimati", "UTC"]) assert.ok(offered.includes(zone), zone);
});

test("a save that finishes after switching weeks does not replace the shown week with the old one", async () => {
  const iso = (d) => format(d, "yyyy-MM-dd");
  const thisWeek = startOfWeek(new Date(), { weekStartsOn: 0 });
  const [a, b] = [iso(thisWeek), iso(addWeeks(thisWeek, 1))];
  const entry = (id, date, hours) => ({ id, client_id: "c1", client_name: "Acme", entry_date: date, hours, description: "Design", invoice_id: null, invoice_number: null, invoice_status: null });
  const weeks = { [a]: [entry("ea", a, "1.00")], [b]: [entry("eb", b, "3.00")] };
  let saved;
  let reloaded;
  const saving = new Promise((resolve) => { saved = resolve; });
  const reloading = new Promise((resolve) => { reloaded = resolve; });
  let loadsOfA = 0;
  const page = harness("app/[locale]/(dashboard)/time/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": auth,
      "@/components/ui/use-toast": quietToast,
      "@/lib/api": { apiFetch: async (path, init) => {
        if (init?.method === "POST") return saving;
        if (path === "/api/clients") return [{ id: "c1", name: "Acme" }];
        const start = path.match(/^\/api\/time-entries\?start=([\d-]+)/)?.[1];
        if (start === a && ++loadsOfA === 2) return reloading;
        if (start) return weeks[start];
        return path === "/api/dashboard/money" ? null : [];
      } },
    },
  });
  const cells = () => nodes(page.render(), (node) => node.type?.name === "HourCell");
  await page.mount();
  assert.equal(cells()[0].props.value, 1);

  // Type hours into Monday, then go to next week before the save has finished.
  cells()[1].props.onCommit("2");
  await settle();
  find(page.render(), (node) => node.props?.["aria-label"] === "Next week").props.onClick();
  await page.mount();
  assert.equal(cells()[0].props.value, 3);

  // The save lands and reloads the week it was made in.
  saved({});
  await settle();
  reloaded(weeks[a]);
  await settle();
  assert.equal(cells()[0].props.value, 3, "next week still shows its own hours");
});

test("the broken-calendar banner clears once the Calendars page reloads a repaired list", async () => {
  const listeners = {};
  const banner = harness("components/dashboard/calendar-health-banner.tsx", "CalendarHealthBanner", {}, {
    modules: {
      "@clerk/nextjs": auth,
      "next/navigation": { usePathname: () => "/calendars", useRouter: () => ({ push() {} }) },
      "@/lib/api": { apiFetch: async () => [{ id: "1", name: "Work", sync_status: "broken" }] },
    },
    globals: { window: { addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener() {} } },
  });
  await banner.mount();
  assert.equal(banner.render().props.role, "alert");
  listeners["timeiq:calendars-loaded"]({ detail: [{ id: "1", name: "Work", sync_status: "ok" }] });
  assert.equal(banner.render(), null);
});

test("a new booking whose event types fail to load reports the error and can be retried", async () => {
  const toasts = [];
  const opened = [];
  let fail = true;
  const dialog = harness("components/bookings/new-booking-dialog.tsx", "NewBookingDialog", {
    open: true, onOpenChange: (open) => opened.push(open), start: new Date("2026-11-03T15:00:00Z"), onCreated() {},
  }, {
    modules: {
      "@clerk/nextjs": auth,
      "@/components/ui/use-toast": { useToast: () => ({ toast: (t) => toasts.push(t) }) },
      "@/lib/api": { apiFetch: async () => {
        if (fail) throw new Error("Network down");
        return [{ id: "e1", name: "Intro", duration: 30, location: null, is_active: true }];
      } },
    },
  });
  await dialog.mount();
  const hasCreateFirst = () => nodes(dialog.render(), (node) => node.props?.children === en.bookings.new.needEventType).length > 0;
  assert.equal(hasCreateFirst(), false, "a failed load is not an account without event types");
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].description, "Network down");
  assert.equal(opened.at(-1), false);

  // Opening it again asks again.
  fail = false;
  await dialog.mount();
  assert.equal(nodes(dialog.render(), (node) => node.type === "SelectItem").length, 1);
});

test("availability shows all seven days when only some have saved hours", async () => {
  const saved = [0, 1, 2, 3, 4].map((day) => ({ id: `r${day}`, day_of_week: day, start_time: "09:00:00", end_time: "17:00:00", is_active: true }));
  let sent;
  const page = harness("app/[locale]/(dashboard)/availability/page.tsx", "default", {}, {
    modules: {
      "@clerk/nextjs": auth,
      "@/components/ui/use-toast": quietToast,
      "@/lib/api": { apiFetch: async (_path, init) => {
        if (init?.method === "PUT") sent = JSON.parse(init.body).rules;
        return saved;
      } },
    },
  });
  await page.mount();
  const switches = () => nodes(page.render(), (node) => node.type === "Switch");
  assert.equal(switches().length, 7);
  assert.equal(switches()[5].props.checked, false, "a day with no saved hours is off");

  // A switched-off day keeps a bad range out of the save: the server checks every day.
  switches()[4].props.onCheckedChange(true);
  const friday = nodes(page.render(), (node) => node.type === "Select").at(-1);
  friday.props.onValueChange("08:00:00");
  switches()[4].props.onCheckedChange(false);
  find(page.render(), (node) => node.type === "Button" && node.props.children === en.availability.save).props.onClick();
  await settle();
  assert.equal(sent.length, 7);
  assert.ok(sent.every((rule) => rule.end_time > rule.start_time));
});
