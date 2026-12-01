import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "subscribe-to-calendar-in-outlook",
  title: "How to subscribe to a calendar in Outlook (web, Windows, phone)",
  description:
    "Subscribe to a calendar in Outlook with an iCal link: the exact steps for Outlook on the web, new Outlook and classic Outlook, plus fixes when it won't add.",
  date: "2026-12-25",
  minutes: 4,
  keyword: "subscribe to calendar outlook",
  image: "/blog/subscribe-to-calendar-in-outlook.webp",
  imageAlt:
    "An illustrated Outlook-style calendar receiving a stream of events from a school, a sports team and a holiday calendar through a single link.",
  body: (
    <>
      <p>
        To subscribe to a calendar in Outlook, you need the calendar&apos;s web address (an iCal link that usually ends
        in <code>.ics</code>). In Outlook on the web, open Calendar, select <strong>Add calendar</strong>, choose{" "}
        <strong>Subscribe from web</strong>, paste the link and select <strong>Import</strong>. The calendar then shows
        up next to your own and updates by itself whenever the owner changes it.
      </p>
      <p>
        That covers most people. The rest of this guide walks through the same job in new Outlook for Windows and
        classic Outlook, explains how a subscription differs from an import, and lists what to try when Outlook refuses
        to add the link.
      </p>

      <h2>Subscribe or import: pick the right one first</h2>
      <p>Outlook offers two ways to bring in someone else&apos;s calendar, and they behave very differently.</p>
      <ul>
        <li>
          <strong>Subscribe from web</strong> keeps a live connection to the link. When the school moves a parent
          evening or the team adds a game, the change reaches your Outlook calendar on the next refresh.
        </li>
        <li>
          <strong>Upload from file</strong> (import) copies the events in a <code>.ics</code> file once. Nothing updates
          afterwards, even if the owner edits the original.
        </li>
      </ul>
      <p>
        Microsoft suggests importing for things that never change, like tide tables, and subscribing for anything that
        does, like school calendars or fixture lists. If you aren&apos;t sure, subscribe. You can always remove it
        later.
      </p>

      <h2>Where to find the calendar link</h2>
      <p>
        The link has to be a public or private iCal address, and most calendar apps can give you one. A few common
        places to look:
      </p>
      <ul>
        <li>
          <strong>Google Calendar:</strong> in the calendar&apos;s <em>Settings and sharing</em>, the integrate section
          lists a public address and a secret address in iCal format.
        </li>
        <li>
          <strong>Schools, clubs and sports leagues:</strong> look for a button labelled subscribe, iCal, or add to
          calendar. Copy the link instead of downloading the file.
        </li>
        <li>
          <strong>Booking and project tools:</strong> many publish a calendar feed in their settings.
        </li>
      </ul>
      <p>
        If you want the background on what these links are and how private they are, read{" "}
        <Link href="/blog/what-is-an-ics-calendar-link">what an ICS calendar link is</Link>.
      </p>

      <h2>How to subscribe to a calendar in Outlook on the web</h2>
      <p>
        Outlook on the web (and Outlook.com for personal accounts) is the most reliable place to add a subscription,
        and anything you add there also appears in your other Outlook apps on the same account.
      </p>
      <ol>
        <li>Sign in at outlook.com or your work or school Outlook on the web.</li>
        <li>
          Select <strong>Calendar</strong> in the navigation pane. If you can&apos;t see the calendar list, select the
          three-lines icon at the top to expand it.
        </li>
        <li>
          Select <strong>Add calendar</strong>.
        </li>
        <li>
          Choose <strong>Subscribe from web</strong>.
        </li>
        <li>Paste the calendar&apos;s link. Give it a name and a color if you like.</li>
        <li>
          Select <strong>Import</strong> (work and school accounts may also ask you to select <strong>Save</strong>).
        </li>
      </ol>
      <p>
        The new calendar appears in your calendar list. Tick or untick it to show or hide its events next to your own.
      </p>

      <h2>New Outlook for Windows and classic Outlook</h2>
      <h3>New Outlook for Windows</h3>
      <ol>
        <li>Switch to the Calendar view.</li>
        <li>
          Select <strong>Add calendar</strong> in the navigation menu.
        </li>
        <li>
          In the window that opens, select <strong>Subscribe from web</strong>.
        </li>
        <li>
          Paste the calendar link and select <strong>Import</strong>.
        </li>
      </ol>
      <h3>Classic Outlook (Microsoft 365, 2019, 2016)</h3>
      <ol>
        <li>Switch to the Calendar module.</li>
        <li>
          In the <strong>Manage Calendars</strong> group on the toolbar, select <strong>Open Calendar</strong>.
        </li>
        <li>
          Choose <strong>From Internet</strong>.
        </li>
        <li>
          Paste the calendar link and select <strong>OK</strong>.
        </li>
      </ol>
      <h3>Outlook for Mac and the phone apps</h3>
      <p>
        The simplest route on a Mac, iPhone or Android phone is to add the subscription in Outlook on the web once.
        Because the subscription is stored with your account, it then shows up in the Outlook apps signed in to that
        same account, so you don&apos;t have to repeat the steps on each device.
      </p>

      <h2>When Outlook won&apos;t add the calendar</h2>
      <p>
        Sometimes a progress window flashes, then nothing happens and no calendar appears. Microsoft documents this:
        some servers reject the way the desktop apps (classic and new Outlook) ask about sign-in, and the subscription
        quietly fails. The fix is to add it through Outlook on the web instead, which doesn&apos;t have that problem.
        In classic Outlook it then appears under <em>Other Calendars</em>.
      </p>
      <p>A few other things to check:</p>
      <ul>
        <li>
          <strong>The link starts with webcal://.</strong> Try changing it to <code>https://</code> and pasting again.
        </li>
        <li>
          <strong>You pasted a page link, not a feed link.</strong> The feed is usually a long address that ends in{" "}
          <code>.ics</code> or contains &ldquo;ical&rdquo;.
        </li>
        <li>
          <strong>The feed is private and was reset.</strong> If the owner regenerated their secret link, the old one
          stops working. Ask for the new one.
        </li>
        <li>
          <strong>Updates look slow.</strong> Subscribed calendars refresh every few hours, and Microsoft warns a change
          can take more than a day to appear. You can&apos;t force a faster refresh, so for anything time-critical,
          check the source.
        </li>
      </ul>

      <h2>Seeing subscribed calendars when people book you</h2>
      <p>
        A subscription shows you the events, but a booking page might not see them. If you share a scheduling link,
        people can still grab a time that clashes with a calendar you only subscribed to in Outlook. TimeIQ reads
        Google, Outlook and any iCal link directly, so the school run or a shared family calendar blocks those times
        on your booking page too. It also gives you one private combined feed you can subscribe to in Outlook, so all
        your calendars land in one place. If you juggle Outlook alongside Google, the guide to{" "}
        <Link href="/blog/sync-outlook-and-google-calendar">syncing Outlook and Google Calendar</Link> covers the
        options.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I edit events in a calendar I subscribed to?</h3>
      <p>
        No. A subscription is read-only in Outlook. Only the owner can change the events, and their changes flow to you
        on the next refresh.
      </p>
      <h3>How do I remove a subscribed calendar from Outlook?</h3>
      <p>
        In your calendar list, right-click the calendar (or open its menu) and choose the option to remove or delete
        it. This only removes it from your Outlook. The original calendar is untouched.
      </p>
      <h3>Does subscribing share my calendar with the owner?</h3>
      <p>
        No. Subscribing only reads their feed. They can&apos;t see your events unless you share your calendar with them
        separately.
      </p>
      <p>
        Want every calendar you subscribe to counted when people book you? <Link href="/#start">Start free</Link> with
        your first seven meetings on us.
      </p>
    </>
  ),
};
