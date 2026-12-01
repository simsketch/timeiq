import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "what-is-an-ics-calendar-link",
  title: "What is an ICS calendar link? A plain-English guide",
  description:
    "What an ICS calendar file and link are, how they differ, where to find yours in Google, Outlook and iCloud, and how to keep a private link private.",
  date: "2026-12-07",
  minutes: 5,
  keyword: "ics calendar",
  image: "/blog/what-is-an-ics-calendar-link.webp",
  imageAlt:
    "An illustrated calendar page with a small chain link icon, sending copies of its events to a phone, a laptop and a tablet.",
  body: (
    <>
      <p>
        An ICS calendar is a calendar saved in the iCalendar format, the shared language almost every calendar app
        speaks. It comes in two forms: an <strong>.ics file</strong>, which is a one-time snapshot of one or more
        events, and an <strong>ICS link</strong> (also called an iCal link, webcal link or calendar feed), which is a
        web address that always serves the latest version of a calendar.
      </p>
      <p>
        The short version: a file is a copy, a link is a subscription. If you want events to stay up to date in
        another app, you want the link. Below you&apos;ll find how both work, where to get your own link in Google
        Calendar, Outlook and iCloud, and the one privacy rule that matters most.
      </p>

      <h2>What is inside an ICS calendar file</h2>
      <p>
        Open an .ics file in a text editor and you&apos;ll see plain text. Each event sits between{" "}
        <code>BEGIN:VEVENT</code> and <code>END:VEVENT</code> lines, with fields such as <code>SUMMARY</code> (the
        title), <code>DTSTART</code> and <code>DTEND</code> (start and end), <code>LOCATION</code>,{" "}
        <code>DESCRIPTION</code> and <code>RRULE</code> for events that repeat. The format is an open standard, which
        is why a file made by one app opens in another.
      </p>
      <p>You meet .ics files all the time without noticing:</p>
      <ul>
        <li>The &ldquo;Add to calendar&rdquo; attachment on a flight, concert or webinar confirmation.</li>
        <li>Meeting invites sent from one calendar system to another.</li>
        <li>An export or backup of a whole calendar.</li>
      </ul>
      <p>
        When you open the file, your calendar app adds the events once. If the organizer changes the time later, your
        copy doesn&apos;t change unless they send you a new invite.
      </p>

      <h2>ICS file vs ICS calendar link</h2>
      <p>
        An ICS link points to the same kind of text, but it lives on a server and gets regenerated whenever the
        calendar changes. Your calendar app checks the link on a schedule and pulls in updates. That makes links the
        right choice for:
      </p>
      <ul>
        <li>School, sports and team schedules that change through the season.</li>
        <li>Holiday, shift or on-call rotas published by someone else.</li>
        <li>Seeing your own calendar from one app inside another, for example a work Outlook calendar inside Google.</li>
        <li>Letting a scheduling tool see when you&apos;re busy.</li>
      </ul>
      <p>
        Two things to know about subscriptions. They&apos;re read-only, so you can&apos;t edit the events from the
        app that subscribes. And they aren&apos;t instant: each app decides how often to refresh, and some take hours
        to show a change. If you need same-minute accuracy, a direct account connection beats a feed.
      </p>

      <h2>How to find your ICS calendar link</h2>
      <h3>Google Calendar</h3>
      <ol>
        <li>Open Google Calendar on a computer.</li>
        <li>Click the Settings menu at the top right, then <strong>Settings</strong>.</li>
        <li>On the left, under &ldquo;Settings for my calendars&rdquo;, click the calendar you want.</li>
        <li>Click <strong>Integrate calendar</strong>.</li>
        <li>
          Copy the link under <strong>Secret address in iCal format</strong>. If your work or school account
          doesn&apos;t show it, your administrator has turned it off.
        </li>
      </ol>
      <h3>Outlook (web and new Outlook)</h3>
      <ol>
        <li>Open your calendar and select <strong>Settings</strong> (the gear icon).</li>
        <li>Go to <strong>Calendar</strong>, then <strong>Shared calendars</strong>.</li>
        <li>Under <strong>Publish a calendar</strong>, choose the calendar and how much detail to show, then select <strong>Publish</strong>.</li>
        <li>Copy the <strong>ICS</strong> link. The HTML link is for viewing in a browser.</li>
      </ol>
      <p>
        If you don&apos;t see a Publish section, your organization has probably blocked publishing. Menu labels can
        shift slightly between Outlook versions, so look for the same words nearby.
      </p>
      <h3>iCloud (iPhone, iPad, Mac)</h3>
      <p>
        In Apple&apos;s Calendar app, open the info screen for an iCloud calendar and turn on{" "}
        <strong>Public Calendar</strong>, then share the link it gives you. This one is public to anyone who has the
        link, so use it for calendars that hold nothing sensitive.
      </p>
      <p>
        For the reverse direction, adding someone else&apos;s link to your own app, see our guide on{" "}
        <Link href="/blog/add-ics-calendar-to-google-calendar">adding an ICS calendar to Google Calendar</Link>.
      </p>

      <h2>How to subscribe to an ICS link</h2>
      <ul>
        <li>
          <strong>Google Calendar:</strong> on a computer, next to &ldquo;Other calendars&rdquo; open the add menu,
          choose <strong>From URL</strong>, paste the link and click <strong>Add calendar</strong>. Subscriptions are
          added on the web, and then show up in the phone app.
        </li>
        <li>
          <strong>iPhone and iPad (iOS 26):</strong> in the Calendar app, tap <strong>Calendars</strong>, then{" "}
          <strong>Add Calendar</strong>, then <strong>Add Subscription Calendar</strong>. Paste the address, tap{" "}
          <strong>Find</strong>, pick a name and color, and tap <strong>Done</strong>.
        </li>
        <li>
          <strong>Outlook:</strong> use <strong>Add calendar</strong> and the option to subscribe from the web, then
          paste the link.
        </li>
      </ul>

      <h2>Keep your secret ICS link secret</h2>
      <p>
        A private ICS link works like a password that never asks who you are. Anyone who has it can read the
        calendar, with no sign-in. Google says it plainly: only you should know the secret address.
      </p>
      <ul>
        <li>Paste it only into apps and services you trust.</li>
        <li>Don&apos;t post it in shared docs, group chats or support tickets.</li>
        <li>
          If it leaks, reset it. In Google Calendar, the same Integrate calendar section has a{" "}
          <strong>Reset</strong> button that creates a new address. Then update the link wherever you still use it.
        </li>
        <li>For sharing with people, use the app&apos;s normal sharing with free/busy permissions instead.</li>
      </ul>

      <h2>Using ICS links to stop double bookings</h2>
      <p>
        The most practical use of an ICS calendar link is getting every calendar you have into one view. Many people
        juggle a work calendar, a personal one, a partner&apos;s shared calendar and a school feed, and conflicts
        happen in the gaps between them.
      </p>
      <p>
        <Link href="/">TimeIQ</Link> accepts any iCal (.ics) link alongside direct Google and Outlook connections, so
        iCloud, family, shared and school calendars all count when someone picks a time on your booking link. There
        is no cap on how many calendars you add, and you get one private combined feed back that you can subscribe to
        anywhere. More on that in{" "}
        <Link href="/blog/double-booked-how-to-stop">how to stop getting double booked</Link>.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Is an ICS link the same as a webcal link?</h3>
      <p>
        Yes. A <code>webcal://</code> address is an ICS link with a prefix that tells your device to open a calendar
        app and subscribe. Swap it for <code>https://</code> and it usually works anywhere.
      </p>
      <h3>Can I edit events from a subscribed ICS calendar?</h3>
      <p>
        No. Subscriptions are read-only. Make changes in the app that owns the calendar, and subscribers see them on
        the next refresh.
      </p>
      <h3>Why haven&apos;t my changes shown up yet?</h3>
      <p>
        The subscribing app controls the refresh timing, and some check only a few times a day. Waiting usually fixes
        it; removing and re-adding the link forces a fresh copy.
      </p>
      <p>
        Want every calendar behind one booking link? <Link href="/#start">Start free with TimeIQ</Link>.
      </p>
    </>
  ),
};
