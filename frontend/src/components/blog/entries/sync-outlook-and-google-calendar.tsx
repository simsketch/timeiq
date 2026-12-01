import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "sync-outlook-and-google-calendar",
  title: "How to sync Outlook and Google Calendar (both directions)",
  description:
    "Sync calendars between Outlook and Google: show Google in Outlook, show Outlook in Google, and fix the delays and double bookings that come with it.",
  date: "2026-12-15",
  minutes: 4,
  keyword: "sync calendars outlook",
  image: "/blog/sync-outlook-and-google-calendar.webp",
  imageAlt:
    "Illustration of a blue Outlook-style calendar and a Google-style calendar side by side, with arrows passing events between them.",
  body: (
    <>
      <p>
        The simplest way to sync calendars between Outlook and Google is to subscribe each one to the other&apos;s
        private calendar link. Google gives you a secret iCal address you can paste into Outlook, and Outlook can
        publish an ICS link you can add to Google. Both are free and take a few minutes.
      </p>
      <p>
        There is a catch worth knowing up front: subscriptions are read-only and they refresh on the provider&apos;s
        schedule, which can be hours. Below are the steps for each direction, what to expect, and how to avoid the
        double bookings that slow syncing causes.
      </p>

      <h2>Show your Google Calendar in Outlook</h2>
      <p>First, copy Google&apos;s private link:</p>
      <ol>
        <li>Open Google Calendar on a computer.</li>
        <li>
          Under <strong>My calendars</strong>, hover over the calendar, click the three dots, and choose{" "}
          <strong>Settings and sharing</strong>.
        </li>
        <li>
          Scroll to <strong>Integrate calendar</strong> and copy the <strong>Secret address in iCal format</strong>.
        </li>
      </ol>
      <p>
        If you use a work or school Google account and don&apos;t see the secret address, your administrator may have
        turned off external sharing.
      </p>
      <p>Then subscribe in new Outlook for Windows or Outlook on the web:</p>
      <ol>
        <li>Go to your calendar.</li>
        <li>Below the calendar grid on the left, select <strong>Add calendar</strong>.</li>
        <li>Select <strong>Subscribe from web</strong>.</li>
        <li>Paste the link, give the calendar a name and color, and select <strong>Import</strong>.</li>
      </ol>
      <p>
        In classic Outlook, Microsoft&apos;s instructions use a one-time import instead (
        <strong>File</strong>, <strong>Open &amp; Export</strong>, <strong>Import/Export</strong>, then{" "}
        <strong>Import an iCalendar (.ics) or vCalendar file</strong>). That copy is a snapshot and won&apos;t update,
        so the subscription route is better if you can use new Outlook or the web.
      </p>

      <h2>Show your Outlook calendar in Google Calendar</h2>
      <p>First, publish an ICS link from Outlook on the web or Outlook.com:</p>
      <ol>
        <li>In Calendar, select <strong>Settings</strong> (the gear icon).</li>
        <li>Open the <strong>Shared calendars</strong> section of calendar settings.</li>
        <li>
          Under <strong>Publish a calendar</strong>, choose the calendar and how much detail to show. &ldquo;Can view
          when I&apos;m busy&rdquo; is enough if you only need to block time.
        </li>
        <li>Select <strong>Publish</strong> and copy the ICS link.</li>
      </ol>
      <p>
        Some work accounts hide the publish option. If it&apos;s missing, ask your IT team whether calendar publishing
        is allowed.
      </p>
      <p>Then add it to Google:</p>
      <ol>
        <li>Open Google Calendar on a computer.</li>
        <li>
          Next to <strong>Other calendars</strong>, click the plus button (<strong>Add other calendars</strong>), then{" "}
          <strong>From URL</strong>.
        </li>
        <li>Paste the ICS link and click <strong>Add calendar</strong>.</li>
      </ol>
      <p>
        It appears under <strong>Other calendars</strong> and shows up in the Google Calendar phone app too. You
        can&apos;t add a calendar by URL from the app itself. For more detail, see our guide to{" "}
        <Link href="/blog/add-ics-calendar-to-google-calendar">adding an ICS calendar to Google Calendar</Link>.
      </p>

      <h2>What to expect when you sync calendars in Outlook and Google</h2>
      <ul>
        <li>
          <strong>It&apos;s one-way, twice.</strong> Each side shows the other as a read-only overlay. To edit an Outlook
          event, you still open Outlook.
        </li>
        <li>
          <strong>Updates lag.</strong> Microsoft says Outlook on the web can take more than 24 hours to pick up changes
          to a subscribed calendar. Google doesn&apos;t publish a refresh schedule, and in practice it can be several
          hours.
        </li>
        <li>
          <strong>Other people can&apos;t see the overlay.</strong> A coworker checking your Outlook free/busy sees only
          your Outlook events. Your subscribed Google calendar doesn&apos;t count as busy for them.
        </li>
        <li>
          <strong>The links are private keys.</strong> Anyone with them can read your calendar. If one leaks, reset it
          (Google has a reset option next to the secret address; in Outlook, unpublish and publish again).
        </li>
      </ul>

      <p>
        For most people, one direction is enough. If you mainly work in Outlook, bring Google into Outlook and stop
        there. If your phone runs on Google Calendar, bring Outlook into Google. Doing both is useful when you switch
        between the two apps during the day, but it also means two subscriptions to keep an eye on.
      </p>

      <h2>When you need real two-way sync</h2>
      <p>
        If you need events copied in both directions, or busy blocks placed in your work calendar so
        colleagues see them, use a dedicated sync service. OneCal and CalendarBridge are built for exactly that job, and
        they have paid plans starting at a few dollars a month. Our pages comparing{" "}
        <Link href="/compare/onecal">OneCal</Link> and <Link href="/compare/calendarbridge">CalendarBridge</Link> lay
        out their plans and limits.
      </p>
      <p>
        Another option, if your main worry is people booking you into conflicts: skip mirroring and use a booking link
        that reads every calendar directly. TimeIQ connects to Google and Outlook or Microsoft 365 accounts, plus any
        calendar with an iCal link, and only offers times when all of them are free. It also gives you one private
        combined feed you can subscribe to in Outlook, Google or Apple Calendar, so you can see everything in whichever
        app you open. It doesn&apos;t copy events into your work calendar the way a sync tool does, so if colleagues
        need to see your personal busy time, a sync tool is the better fit.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I sync Outlook and Google Calendar both ways for free?</h3>
      <p>
        You can view each in the other for free with subscription links, but neither direction is editable and both lag.
        True two-way sync usually needs a third-party sync tool.
      </p>
      <h3>Why are changes from Google not showing in Outlook?</h3>
      <p>
        Subscribed calendars refresh on Outlook&apos;s schedule, which Microsoft says can take more than 24 hours. If
        nothing has updated after a day, remove the calendar and subscribe again with a fresh link.
      </p>
      <h3>Can I use the busy-only option?</h3>
      <p>
        Yes. When you publish from Outlook, &ldquo;Can view when I&apos;m busy&rdquo; shares blocks of time without
        titles or details. That is enough to avoid conflicts and keeps your meeting names private.
      </p>
      <p>
        Scheduling across offices too? The free <Link href="/tools/time-zone-overlap">time zone overlap tool</Link>{" "}
        shows the hours that work for everyone.
      </p>
    </>
  ),
};
