// Competitor facts come from each company's own pricing, help and app-store pages, checked on CHECKED_ON.
// Each mark cites the page it came from (data/*.json, `source`). "no" means we found no mention there.
// "yes" means every plan has it; "partial" means only some (paid) plans, or only part of it (e.g. buffers for travelTime).
// shortcut: hand-maintained, re-check every few months (or when a competitor reprices).
import calendly from "./data/calendly.json";
import calCom from "./data/cal-com.json";
import acuity from "./data/acuity.json";
import savvycal from "./data/savvycal.json";
import doodle from "./data/doodle.json";
import onecal from "./data/onecal.json";
import calendarbridge from "./data/calendarbridge.json";
import reclaim from "./data/reclaim.json";

export const CHECKED_ON = "2026-12-18";

export type Mark = "yes" | "partial" | "no";
export interface Cell {
  mark: Mark;
  note: string;
  source?: string;
}

/** The feature grid, by section: [id, label]. */
export const GROUPS = [
  {
    label: "Booking links",
    features: [
      ["bookingLink", "Personal booking page"],
      ["shareTimes", "Share your free times as text or a picture, in several time zones"],
      ["eventTypes", "Several meeting types on the free plan"],
      ["buffers", "Buffers before and after"],
      ["limits", "Minimum notice and daily limits"],
      ["questions", "Questions on the booking form"],
      ["reminders", "Automatic reminders"],
      ["payments", "Paid bookings"],
      ["embed", "Embed on your website"],
      ["whiteLabel", "Remove the vendor's branding"],
      ["videoLinks", "Video link created for each booking"],
    ],
  },
  {
    label: "Calendars",
    features: [
      ["google", "Google Calendar"],
      ["outlook", "Outlook and Microsoft 365"],
      ["icloud", "iCloud"],
      ["icsFeeds", "Any calendar's iCal (.ics) link"],
      ["calCount", "How many calendars are checked"],
      ["combinedFeed", "One feed of every calendar and booking"],
      ["emailImport", "Forward a schedule (PDF, screenshot or email) and it lands on your calendar"],
      ["travelTime", "Travel time blocked around events"],
    ],
  },
  {
    label: "AI scheduling",
    features: [
      ["aiChat", "Assistant that books meetings for you"],
      ["voice", "Speak a request"],
      ["emailAgent", "CC an assistant on an email thread"],
      ["mcp", "Works with Claude and ChatGPT (MCP)"],
    ],
  },
  {
    label: "Groups and teams",
    features: [
      ["groupScheduling", "Find a time with several people"],
      ["recurring", "Repeating weekly meetings"],
      ["polls", "Meeting polls"],
      ["roundRobin", "Round robin"],
      ["routing", "Routing forms"],
      ["teams", "Team accounts"],
    ],
  },
  {
    label: "Plans and apps",
    features: [
      ["freePlan", "Free to start"],
      ["publicPrices", "Prices published online"],
      ["iosApp", "iPhone app"],
      ["androidApp", "Android app"],
      ["pushAlerts", "Phone notifications when someone books"],
      ["openSource", "Open source"],
      ["languages", "Languages"],
    ],
  },
] as const;

export type FeatureId = (typeof GROUPS)[number]["features"][number][0];
export const FEATURES: FeatureId[] = GROUPS.flatMap((g) => g.features.map((f) => f[0]));

export const TIMEIQ_PRICE = "First 7 meetings free, then $19 a year for the first 100 founding members, then $29 a year";

/** TimeIQ's own column: what a new account gets today. */
export const US: Record<FeatureId, Cell> = {
  bookingLink: { mark: "yes", note: "" },
  eventTypes: { mark: "yes", note: "As many as you like" },
  buffers: { mark: "yes", note: "" },
  limits: { mark: "yes", note: "Minimum notice, daily caps and how far ahead people can book" },
  shareTimes: { mark: "yes", note: "Copy as text or save a picture, in the time zones you pick" },
  questions: { mark: "partial", note: "Phone, company and website, optional or required, plus a notes box" },
  reminders: { mark: "yes", note: "Email reminders to guests, and to you if you like" },
  payments: { mark: "yes", note: "Stripe, on every plan" },
  embed: { mark: "yes", note: "" },
  whiteLabel: { mark: "yes", note: "Show your own name and logo" },
  videoLinks: { mark: "partial", note: "Your own Zoom, Meet or Teams link on each meeting type" },
  google: { mark: "yes", note: "" },
  outlook: { mark: "yes", note: "" },
  icloud: { mark: "yes", note: "Through its private calendar link" },
  icsFeeds: { mark: "yes", note: "Shared, subscribed and school calendars too" },
  calCount: { mark: "yes", note: "Unlimited" },
  combinedFeed: { mark: "yes", note: "One private feed you can subscribe to anywhere" },
  emailImport: { mark: "yes", note: "Email it to your private address; TimeIQ reads the events and adds them" },
  travelTime: { mark: "yes", note: "Add travel time to any event; bookings stay clear of it" },
  aiChat: { mark: "yes", note: "Ask TimeIQ finds the time, books it and sends invites" },
  voice: { mark: "yes", note: "In the web app (Chrome, Edge, Safari)" },
  emailAgent: { mark: "yes", note: "CC agent@timeiq.app" },
  mcp: { mark: "yes", note: "" },
  groupScheduling: { mark: "yes", note: "Everyone shares free times or ticks yours; you book the best fit" },
  recurring: { mark: "partial", note: "Weekly or every few weeks, one invite; booked through Ask TimeIQ, Claude or ChatGPT" },
  polls: { mark: "yes", note: "Guests tick the times that work, no account needed" },
  roundRobin: { mark: "no", note: "" },
  routing: { mark: "no", note: "" },
  teams: { mark: "no", note: "Built for one person's schedule" },
  freePlan: { mark: "partial", note: "First 7 meetings free with every feature, no card" },
  publicPrices: { mark: "yes", note: "" },
  iosApp: { mark: "yes", note: "" },
  androidApp: { mark: "yes", note: "" },
  pushAlerts: { mark: "yes", note: "New, moved and cancelled bookings, on iPhone and Android" },
  openSource: { mark: "yes", note: "AGPL-3.0, code on GitHub" },
  languages: { mark: "yes", note: "10, including Spanish, French, German, Japanese and Chinese" },
};

export const US_GLANCE = {
  pricing: "First 7 meetings free; $19 a year for founding members, then $29 a year",
  bestFor: "One busy person with several calendars who wants an assistant to do the booking",
  calendars: "Google, Outlook, iCloud, any iCal link, and schedules you forward by email; unlimited",
  ai: "Ask TimeIQ by typing or speaking, CC it on email, or use it from Claude and ChatGPT",
};

export const GLANCE_ROWS = [
  ["pricing", "Pricing"],
  ["bestFor", "Best for"],
  ["calendars", "Calendars"],
  ["ai", "AI"],
] as const;

interface Research {
  name: string;
  pricing: string;
  pricingUrl: string;
  marks: Record<FeatureId, Cell>;
  glance: typeof US_GLANCE & { basedIn?: string };
  fit: string;
  switching: string;
  sources: string[];
}

export interface Competitor extends Research {
  slug: string;
  headline: string;
  summary: string;
  /** What TimeIQ adds over this competitor. */
  adds: string[];
}

const c = (r: unknown, extra: Omit<Competitor, keyof Research>): Competitor => ({ ...(r as Research), ...extra });

export const COMPETITORS: Competitor[] = [
  c(calendly, {
    slug: "calendly",
    headline: "the same booking link, for a fraction of the price",
    summary:
      "Calendly is the best-known booking link, built for teams and sales routing. TimeIQ is for one person who wants every calendar checked and an assistant they can just tell what to book.",
    adds: [
      "At the founder price, a year of TimeIQ costs less than two months of Calendly Standard.",
      "Every calendar counts, including iCloud and any iCal link, with no cap of 6.",
      "Tell Ask TimeIQ what you need, by typing or speaking, and it books the meeting.",
      "Weekly repeating meetings go out as one invite.",
      "Forward a schedule as a PDF, screenshot or email and the events land on your calendar.",
    ],
  }),
  c(calCom, {
    slug: "cal-com",
    headline: "an assistant that books for you, with less setup",
    summary:
      "Cal.com has a generous free plan and team features like round robin and routing. TimeIQ is an assistant for one busy person that you can talk to or CC on email, and its code is open source under the AGPL.",
    adds: [
      "Speak a request, or CC TimeIQ on an email thread, and it books the meeting.",
      "Repeating meetings without a team plan, plus meeting polls.",
      "Forward a schedule as a PDF, screenshot or email and the events land on your calendar.",
      "One private feed of every calendar and booking you can subscribe to anywhere.",
    ],
  }),
  c(acuity, {
    slug: "acuity-scheduling",
    headline: "an assistant that books your meetings for you",
    summary:
      "Acuity is built for service businesses: classes, packages, intake forms and many payment options. TimeIQ is for people who book meetings and want an assistant to do it.",
    adds: [
      "A free start, and a year at the founder price costs about one month of Acuity Starter.",
      "Type or speak a request, or CC TimeIQ on email, and it books the meeting for you.",
      "Any iCal link counts toward your free time.",
      "Connects to Claude, ChatGPT and other AI assistants.",
    ],
  }),
  c(savvycal, {
    slug: "savvycal",
    headline: "a booking link that also books for you",
    summary:
      "SavvyCal has a polished link that overlays your invitee's calendar on yours. TimeIQ adds an assistant you can talk to, mobile apps and a free start, at a much lower price.",
    adds: [
      "People can book you on the free start; SavvyCal's free plan takes no bookings.",
      "$19 a year at the founder price instead of $120.",
      "Ask TimeIQ books meetings from a typed or spoken request.",
      "iPhone and Android apps, and repeating weekly meetings.",
    ],
  }),
  c(doodle, {
    slug: "doodle",
    headline: "group polls, plus everything after the poll",
    summary:
      "Doodle made group polls the default way to find a time. TimeIQ finds the time across everyone's calendars and books it, from one request.",
    adds: [
      "Ask for the meeting and TimeIQ emails everyone, finds a time that works and books it.",
      "Any iCal link counts, so shared calendars block time too.",
      "Repeating meetings, and an embeddable booking page.",
      "Share your free times as text or a picture, in several time zones.",
      "An assistant you can type to, talk to or CC on email.",
    ],
  }),
  c(onecal, {
    slug: "onecal",
    headline: "every calendar checked, and an assistant that books",
    summary:
      "OneCal keeps several calendars in sync with each other and adds booking links. TimeIQ reads every calendar where it lives and books meetings for you, with a free start.",
    adds: [
      "A free start; OneCal has a 14-day trial and no free plan.",
      "Reads any iCal link directly, without importing it into Google or Outlook first.",
      "Speak a request or CC TimeIQ on email.",
      "Unlimited calendars for $29 a year, instead of 5 calendars for $120.",
      "Forward a schedule as a PDF, screenshot or email and the events land on your calendar.",
    ],
  }),
  c(calendarbridge, {
    slug: "calendarbridge",
    headline: "one link that sees every calendar, with nothing copied",
    summary:
      "CalendarBridge copies busy time between your calendars so each one looks full. TimeIQ checks every calendar directly when someone books, so nothing needs copying.",
    adds: [
      "Your calendars stay clean, because TimeIQ reads each one where it lives.",
      "A free start instead of a trial.",
      "Speak a request in the web app, or type it.",
      "Unlimited calendars at one yearly price.",
      "Meeting polls, and weekly meetings that go out as one invite.",
    ],
  }),
  c(reclaim, {
    slug: "reclaim",
    headline: "AI that books meetings, on every calendar you use",
    summary:
      "Reclaim plans your week in Google or Outlook: focus time, habits and tasks. TimeIQ is the assistant that books meetings with other people, across iCloud and any calendar link too.",
    adds: [
      "iCloud and any iCal link work directly.",
      "CC TimeIQ on an email thread, or speak your request.",
      "iPhone and Android apps; Reclaim has none.",
      "Paid bookings through Stripe.",
      "Forward a schedule as a PDF, screenshot or email and the events land on your calendar.",
    ],
  }),
];

export const competitorBySlug = (slug: string) => COMPETITORS.find((x) => x.slug === slug);

/** Full and partial marks, for the scoreboard. */
export function score(marks: Record<FeatureId, Cell>) {
  const all = FEATURES.map((f) => marks[f].mark);
  return { yes: all.filter((m) => m === "yes").length, partial: all.filter((m) => m === "partial").length, total: all.length };
}
