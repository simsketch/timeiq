// Competitor facts come from each company's own pricing and help pages, checked on CHECKED_ON.
// shortcut: hand-maintained, re-check prices every few months (or when a competitor reprices).
export const CHECKED_ON = "2026-11-30";

export interface Competitor {
  slug: string;
  name: string;
  headline: string;
  summary: string;
  pricingUrl: string;
  /** [feature, TimeIQ, competitor] */
  rows: [string, string, string][];
  weWin: string[];
  theyWin: string[];
}

const T = {
  price: "$19 a year for the first 100 founding members, then $29 a year",
  free: "First 7 meetings free, no card",
  calendars: "Google, Outlook, and any calendar with an iCal link (iCloud included), all checked for conflicts",
  ai: "Ask TimeIQ: type or speak a request and it finds the time, books it and sends the invites. You can also cc TimeIQ on an email thread",
  mcp: "Yes, works with Claude, ChatGPT and other AI assistants",
  recurring: "Yes, weekly or every few weeks, as one repeating invite",
  group: "Yes, find a time with several people",
  payments: "Yes, paid bookings through Stripe",
  mobile: "iOS and Android",
};

export const COMPETITORS: Competitor[] = [
  {
    slug: "calendly",
    name: "Calendly",
    headline: "the same booking link, for a fraction of the price",
    summary:
      "Calendly is the best-known booking link, built for teams and sales routing. TimeIQ is for individuals who want every calendar checked and an assistant they can just tell what to book.",
    pricingUrl: "https://calendly.com/pricing",
    rows: [
      ["Price", T.price, "Standard $10 and Teams $16 per seat per month, billed yearly"],
      ["Free plan", T.free, "Free forever, with 1 event type and 1 calendar"],
      ["Calendars checked for conflicts", T.calendars, "1 on Free, 6 on paid plans. Google and Outlook; new iCloud connections stopped in 2024, and calendars subscribed by link can't be read"],
      ["AI scheduling", T.ai, "Callie, an email scheduling assistant in beta, on paid plans"],
      ["AI assistant connector (MCP)", T.mcp, "Yes, on all plans"],
      ["Recurring meetings", T.recurring, "Not offered"],
      ["Group scheduling", T.group, "Meeting polls"],
      ["Payments for bookings", T.payments, "Stripe and PayPal, on paid plans"],
      ["Mobile app", T.mobile, "iOS and Android"],
    ],
    weWin: [
      "At the founder price, a year of TimeIQ costs less than two months of Calendly Standard.",
      "Every calendar counts, including iCloud and any calendar you can share as a link, with no cap of 6.",
      "Tell Ask TimeIQ what you need, by typing or speaking, and it books the meeting.",
      "Repeating weekly meetings go out as one invite that stays on time across daylight saving changes.",
    ],
    theyWin: [
      "Teams that need round-robin, lead routing and Salesforce integration.",
      "Invitees already know the Calendly flow, which helps in sales.",
    ],
  },
  {
    slug: "cal-com",
    name: "Cal.com",
    headline: "an assistant that books for you, with less setup",
    summary:
      "Cal.com is open source with a generous free plan and team features. TimeIQ is a simpler, hosted assistant for one busy person, with every calendar link checked.",
    pricingUrl: "https://cal.com/pricing",
    rows: [
      ["Price", T.price, "Free for one person; Teams $12 per user per month billed yearly ($16 monthly)"],
      ["Free plan", T.free, "Free forever for one user, with no usage limits"],
      ["Calendars checked for conflicts", T.calendars, "Unlimited. Google, Outlook, Apple Calendar, Zoho and more"],
      ["AI scheduling", T.ai, "Cal.ai, a chat agent that books and moves meetings, plus paid AI phone calls"],
      ["AI assistant connector (MCP)", T.mcp, "Yes, free"],
      ["Recurring meetings", T.recurring, "On Teams and above"],
      ["Group scheduling", T.group, "Not listed on its pricing page"],
      ["Payments for bookings", T.payments, "Stripe and PayPal, including on Free"],
      ["Mobile app", T.mobile, "iOS and Android"],
    ],
    weWin: [
      "Repeating meetings are included, not a team-plan feature.",
      "Any calendar's iCal link works, so shared and subscribed calendars block time too.",
      "Find a time with several people from one request.",
      "Speak your request instead of typing it.",
    ],
    theyWin: [
      "You want open source, or to host it yourself.",
      "You need a free plan with no meeting limit, or team routing forms.",
    ],
  },
  {
    slug: "acuity-scheduling",
    name: "Acuity Scheduling",
    headline: "scheduling for people, not storefronts",
    summary:
      "Acuity is built for service businesses: classes, packages, intake forms and many payment options. TimeIQ is for people who book meetings and want an assistant to do it.",
    pricingUrl: "https://acuityscheduling.com/signup.php",
    rows: [
      ["Price", T.price, "Starter $16, Standard $27, Premium $55 a month, billed yearly ($20, $34, $69 monthly)"],
      ["Free plan", T.free, "None, a 7-day trial"],
      ["Calendars checked for conflicts", T.calendars, "Two-way sync with Google, Outlook, iCloud and Office 365, one per provider"],
      ["AI scheduling", T.ai, "An AI booking assistant for clients on your booking page, Premium only"],
      ["AI assistant connector (MCP)", T.mcp, "None found"],
      ["Recurring meetings", T.recurring, "Yes, recurring appointments"],
      ["Group scheduling", T.group, "Group classes; no polls found"],
      ["Payments for bookings", T.payments, "Stripe, Square, PayPal and Venmo"],
      ["Mobile app", T.mobile, "Mobile admin app"],
    ],
    weWin: [
      "A free start, and at the founder price a year costs less than one month of Acuity Starter.",
      "An assistant that works for you, not only a chat widget for your clients.",
      "Find a time with several people at once.",
      "Connects to Claude, ChatGPT and other AI assistants.",
    ],
    theyWin: [
      "Salons, studios and clinics that sell classes, packages, memberships or gift certificates.",
      "Intake forms and several payment processors, inside a Squarespace site.",
    ],
  },
  {
    slug: "savvycal",
    name: "SavvyCal",
    headline: "a booking link that also books for you",
    summary:
      "SavvyCal has a polished link that overlays your invitee's calendar on yours. TimeIQ adds an assistant you can talk to, at a much lower price.",
    pricingUrl: "https://savvycal.com/pricing",
    rows: [
      ["Price", T.price, "Basic $10 and Premium $17 per user per month, billed yearly ($12 and $20 monthly)"],
      ["Free plan", T.free, "Free to try, but people can only book from your links on a paid plan"],
      ["Calendars checked for conflicts", T.calendars, "Unlimited. Google, Outlook, iCloud and Fastmail"],
      ["AI scheduling", T.ai, "No built-in assistant"],
      ["AI assistant connector (MCP)", T.mcp, "Yes, on all plans"],
      ["Recurring meetings", T.recurring, "Not listed"],
      ["Group scheduling", T.group, "Unlimited polls"],
      ["Payments for bookings", T.payments, "Stripe, Premium only"],
      ["Mobile app", T.mobile, "Not listed"],
    ],
    weWin: [
      "Free for your first 7 meetings, then $19 a year at the founder price instead of $120.",
      "Ask TimeIQ books meetings for you from a typed or spoken request.",
      "Weekly repeating meetings and a mobile app.",
    ],
    theyWin: [
      "Invitees see their own calendar laid over yours, with ranked times.",
      "A very polished booking page design.",
    ],
  },
  {
    slug: "doodle",
    name: "Doodle",
    headline: "group polls, plus everything after the poll",
    summary:
      "Doodle made group polls the default way to find a time. TimeIQ finds the time across everyone's answers and your real calendars, then books it.",
    pricingUrl: "https://doodle.com/en/premium",
    rows: [
      ["Price", T.price, "Pro $132 a year (or $17 monthly); Team $16 per user per month, billed yearly"],
      ["Free plan", T.free, "1 group poll, 1 booking page and 1 sign-up sheet"],
      ["Calendars checked for conflicts", T.calendars, "Up to 10. Google, Microsoft 365 and iCloud; shared calendars can't be connected"],
      ["AI scheduling", T.ai, "None; a support chat only"],
      ["AI assistant connector (MCP)", T.mcp, "None found"],
      ["Recurring meetings", T.recurring, "Not listed"],
      ["Group scheduling", T.group, "Its core feature"],
      ["Payments for bookings", T.payments, "Not listed on its pricing page"],
      ["Mobile app", T.mobile, "iOS and Android"],
    ],
    weWin: [
      "Ask for the meeting and TimeIQ emails everyone, collects the times that work and books one.",
      "Every calendar's iCal link counts, so shared calendars block time too.",
      "Repeating meetings, and paid bookings through Stripe.",
    ],
    theyWin: [
      "Large groups voting on a date, where everyone already knows Doodle.",
      "Sign-up sheets for volunteers and events.",
    ],
  },
];

export const competitorBySlug = (slug: string) => COMPETITORS.find((c) => c.slug === slug);
