import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "add-ics-calendar-to-google-calendar",
  title: "How to add an ICS calendar to Google Calendar (link or file)",
  description:
    "Add an ICS calendar to Google two ways: subscribe to a link that stays updated, or import an .ics file once. Steps, refresh delays and fixes.",
  date: "2026-12-17",
  minutes: 4,
  keyword: "ics calendar google",
  image: "/blog/add-ics-calendar-to-google-calendar.webp",
  imageAlt:
    "Illustration of a small .ics file icon and a link icon flowing into a Google-style calendar grid on a laptop screen.",
  body: (
    <>
      <p>
        There are two ways to get an ICS calendar into Google Calendar, and picking the right one saves a lot of
        confusion. If you have a <strong>link</strong> (it ends in .ics or starts with webcal://), subscribe to it with{" "}
        <strong>Add other calendars</strong>, then <strong>From URL</strong>, and Google keeps it updated. If you have a{" "}
        <strong>file</strong> you downloaded, use <strong>Import &amp; export</strong> in Settings, and the events are
        copied in once.
      </p>
      <p>
        Both have to be done on a computer, in Google Calendar on the web. After that, everything shows up in the Google
        Calendar app on your phone too.
      </p>

      <h2>Link or file: which do you have?</h2>
      <ul>
        <li>
          <strong>A calendar link</strong> comes from a school, sports league, team schedule, another calendar app (iCloud,
          Outlook) or a booking tool. It looks like <code>https://.../calendar.ics</code> or{" "}
          <code>webcal://...</code>. Subscribe to it, because the source will keep changing.
        </li>
        <li>
          <strong>An .ics file</strong> is something you download or get as an email attachment, such as a single event
          invite, a conference agenda, or an export from another calendar. Import it, because it&apos;s a one-time copy.
        </li>
      </ul>
      <p>
        If someone sends you a link and you download it as a file by accident, go back and copy the link itself
        instead. A subscription follows the source for as long as you keep it, while an imported file stays frozen at
        the moment you downloaded it. For anything that changes during the season, like a school timetable or a
        team&apos;s fixtures, the link is the version you want.
      </p>
      <p>
        Not sure what these files are? Our explainer on{" "}
        <Link href="/blog/what-is-an-ics-calendar-link">what an ICS calendar link is</Link> covers the basics.
      </p>

      <h2>How to subscribe to an ICS calendar in Google</h2>
      <ol>
        <li>Open Google Calendar in a browser on your computer.</li>
        <li>
          On the left, next to <strong>Other calendars</strong>, click the plus button (<strong>Add other
          calendars</strong>).
        </li>
        <li>Click <strong>From URL</strong>.</li>
        <li>Paste the calendar link.</li>
        <li>Click <strong>Add calendar</strong>.</li>
      </ol>
      <p>
        The calendar appears on the left under <strong>Other calendars</strong>. Click its three dots to change the
        color or rename it. Google&apos;s help center notes you can&apos;t subscribe to a new calendar from the Android,
        iPhone or iPad app, but calendars added on the web show up in the app.
      </p>
      <p>
        <strong>Tip:</strong> if Google won&apos;t accept a link that starts with <code>webcal://</code>, try replacing
        that part with <code>https://</code> and adding it again. The rest of the address stays the same.
      </p>

      <h2>How to import an .ics file into Google Calendar</h2>
      <ol>
        <li>Open Google Calendar on your computer.</li>
        <li>At the top right, click the Settings gear, then <strong>Settings</strong>.</li>
        <li>In the left menu, click <strong>Import &amp; export</strong>.</li>
        <li>Click <strong>Select file from your computer</strong> and choose the .ics file.</li>
        <li>Choose which calendar should receive the events. By default it&apos;s your primary calendar.</li>
        <li>Click <strong>Import</strong>.</li>
      </ol>
      <p>
        If you exported a .zip from another Google account, unzip it first and import each .ics file separately. Guests
        and video meeting details aren&apos;t imported, and the events won&apos;t update if the original changes.
      </p>
      <p>
        A good habit: create a new calendar first (for example &ldquo;Conference 2027&rdquo;) and import into that. If
        something goes wrong, you can delete that one calendar instead of hunting through your main one.
      </p>

      <h2>Why your ICS calendar in Google isn&apos;t updating</h2>
      <p>
        This is the most common complaint, and usually nothing is broken. Google fetches subscribed calendars on its own
        schedule and doesn&apos;t publish how often. In practice, changes can take several hours to appear, and you
        can&apos;t force a refresh.
      </p>
      <p>If it still hasn&apos;t updated after a day:</p>
      <ul>
        <li>
          <strong>Check you subscribed, not imported.</strong> Imported events never update. If you see the events in
          your main calendar instead of under <strong>Other calendars</strong>, they were imported.
        </li>
        <li>
          <strong>Open the link in a browser.</strong> If it downloads a file or shows text starting with{" "}
          <code>BEGIN:VCALENDAR</code>, the link works. An error page means the source changed or revoked it.
        </li>
        <li>
          <strong>Remove and re-add it.</strong> Unsubscribe, then add the same link again with <strong>From URL</strong>.
        </li>
        <li>
          <strong>Make sure the link is public or secret, not login-only.</strong> Google can only read links that work
          without signing in.
        </li>
      </ul>

      <h2>Using ICS calendars to avoid double bookings</h2>
      <p>
        Many people add an iCloud or Outlook calendar to Google so their booking page will see it. That works, with one
        weakness: the refresh delay. If your partner adds a dinner to the family calendar at noon, Google may not know
        about it until evening, and a booking page reading Google can still offer that slot.
      </p>
      <p>
        TimeIQ reads iCal links directly, alongside Google and Outlook accounts, so your booking link checks the source
        calendars rather than a copy inside Google. You can connect as many as you need, and it also gives you one
        private combined feed you can subscribe to in Google if you want to see everything in one place. The first 7
        meetings are free. Read more about{" "}
        <Link href="/blog/double-booked-how-to-stop">how to stop getting double booked</Link>.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I add an ICS calendar on the Google Calendar app?</h3>
      <p>
        No. Google says subscribing to a new calendar only works in a computer browser. Add it on the web and it will
        appear in the app.
      </p>
      <h3>Can I edit events in a subscribed ICS calendar?</h3>
      <p>
        No, subscribed calendars are read-only in Google. Edit the event where the calendar comes from, and the change
        will reach Google on its next refresh.
      </p>
      <h3>How do I remove an ICS calendar from Google?</h3>
      <p>
        Hover over it under <strong>Other calendars</strong>, click the three dots, and choose the option to unsubscribe
        or remove it. Imported events have to be deleted individually, or by deleting the calendar you imported them
        into.
      </p>
      <p>
        Coming from Outlook? See <Link href="/blog/sync-outlook-and-google-calendar">how to sync Outlook and Google Calendar</Link>.
      </p>
    </>
  ),
};
