import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "share-google-calendar-on-iphone",
  title: "How to share a Google Calendar on iPhone",
  description:
    "Share a Google Calendar from your iPhone in the Google Calendar app, pick the right permission, and get a shared calendar to show up in Apple's Calendar app.",
  date: "2026-12-10",
  minutes: 4,
  keyword: "share google calendar iphone",
  image: "/blog/share-google-calendar-on-iphone.webp",
  imageAlt:
    "An illustrated iPhone showing a colorful Google calendar, with a share arrow sending it to two smiling people.",
  body: (
    <>
      <p>
        Yes, you can share a Google Calendar on iPhone. Use the <strong>Google Calendar app</strong>, not Apple&apos;s
        built-in Calendar app: tap <strong>Menu</strong>, then <strong>Settings</strong>, pick the calendar, and under
        &ldquo;Shared with&rdquo; tap <strong>Add people or groups</strong>. Choose a permission and tap{" "}
        <strong>Save</strong>. The other person gets an email with a link to add your calendar.
      </p>
      <p>
        Apple&apos;s Calendar app can show your Google calendars, but it can only share iCloud calendars. So sharing
        happens in Google&apos;s app (or on the web), and viewing can happen anywhere. Below are the full steps, what
        each permission means, and how to fix the most common &ldquo;it&apos;s not showing up&rdquo; problems.
      </p>

      <h2>How to share a Google Calendar from your iPhone</h2>
      <p>
        These steps follow Google&apos;s help page for iPhone and iPad. Update the Google Calendar app from the App
        Store first; sharing arrived in the mobile app relatively recently.
      </p>
      <ol>
        <li>Open the Google Calendar app.</li>
        <li>Tap <strong>Menu</strong> at the top left, then <strong>Settings</strong>.</li>
        <li>Select the calendar you want to share.</li>
        <li>
          Under &ldquo;Shared with&rdquo;, tap <strong>Add people or groups</strong>. Search for and choose a name or
          email address. You can add several people at once.
        </li>
        <li>Choose a permission level (explained below).</li>
        <li>Tap <strong>Save</strong>.</li>
      </ol>
      <p>
        If you don&apos;t see the sharing option, the app may be out of date, or your work or school administrator may
        have limited sharing. You can always share from a browser: open calendar.google.com on a computer, click the
        three dots next to the calendar, choose <strong>Settings and sharing</strong>, then <strong>Shared with</strong>{" "}
        and <strong>Add people and groups</strong>.
      </p>

      <h2>Which permission to choose</h2>
      <p>Google offers these levels. Give people the least they need.</p>
      <ul>
        <li>
          <strong>See only free/busy (hide details):</strong> they see blocks of busy time, no titles. Good for
          coworkers and clients who just need your availability.
        </li>
        <li>
          <strong>See event details:</strong> they see titles, locations and notes. Good for a partner or assistant who
          needs to know what you&apos;re doing.
        </li>
        <li>
          <strong>Make changes and see event details:</strong> they can add and edit events. Good for a shared family
          or household calendar. (A variant, &ldquo;Make changes (see private events as free/busy)&rdquo;, keeps your
          private events hidden.)
        </li>
        <li>
          <strong>Make changes and manage sharing:</strong> full control, including who else can see it. Keep this for
          co-owners.
        </li>
      </ul>
      <p>
        Tip: for a family calendar everyone edits, create a separate calendar (say, &ldquo;Family&rdquo;) and share
        that one, instead of your main calendar. Creating a new calendar needs a computer browser.
      </p>

      <h2>How to see a shared Google Calendar on your iPhone</h2>
      <p>When someone shares their calendar with you:</p>
      <ol>
        <li>Open the email Google sends on your iPhone.</li>
        <li>Tap <strong>Open Calendar</strong> (or the link in the email).</li>
        <li>In the Google Calendar app, tap <strong>Menu</strong> to find the calendar in your list.</li>
        <li>If it&apos;s hidden, tick the box next to its name.</li>
      </ol>

      <h3>Show it in Apple&apos;s Calendar app too</h3>
      <p>
        If you prefer the iPhone&apos;s own Calendar app, add your Google account once and the calendars shared with
        you come along:
      </p>
      <ol>
        <li>
          Open <strong>Settings</strong> and go to <strong>Calendar</strong>. On recent iOS versions it sits under{" "}
          <strong>Apps</strong>.
        </li>
        <li>
          Tap <strong>Calendar Accounts</strong>, then <strong>Add Account</strong>, then <strong>Google</strong>.
        </li>
        <li>Sign in, turn on Calendars, and tap <strong>Save</strong>.</li>
        <li>Open the Calendar app, tap <strong>Calendars</strong>, and make sure the shared one is ticked.</li>
      </ol>
      <p>
        For more on keeping several accounts in step, see{" "}
        <Link href="/blog/how-to-sync-calendars-on-iphone">how to sync calendars on iPhone</Link>.
      </p>

      <h3>If the shared calendar still doesn&apos;t appear</h3>
      <ul>
        <li>Confirm they shared it with the same Google account you signed in with on your iPhone.</li>
        <li>Pull down in the Calendar app to refresh, or wait a few minutes for the first sync.</li>
        <li>
          Check that Calendars is switched on for your Google account under Calendar Accounts in Settings.
        </li>
        <li>
          On a work or school account, your administrator may block calendars shared from outside the organization.
        </li>
      </ul>

      <h2>Sharing with someone who doesn&apos;t use Google</h2>
      <p>
        Sharing by email works best when the other person has a Google account. For an iPhone user who only uses
        Apple&apos;s Calendar, you have two options:
      </p>
      <ul>
        <li>
          <strong>Ask them to add a Google account</strong> on their iPhone (steps above). A free Google account is
          enough.
        </li>
        <li>
          <strong>Send a calendar link.</strong> On a computer, open the calendar&apos;s settings, go to{" "}
          <strong>Integrate calendar</strong> and copy the <strong>Secret address in iCal format</strong>. They can
          subscribe to it in Apple&apos;s Calendar. Treat this link like a password: anyone who has it can read your
          events. Our guide to <Link href="/blog/what-is-an-ics-calendar-link">ICS calendar links</Link> explains
          more.
        </li>
      </ul>

      <h2>When sharing a calendar isn&apos;t the right tool</h2>
      <p>
        Sharing makes sense for family and close collaborators. For clients, candidates or anyone booking time with
        you, giving them your whole calendar is more than they need, and it still leaves you trading messages to pick a
        slot.
      </p>
      <p>
        A booking link is cleaner. <Link href="/">TimeIQ</Link> checks your Google calendars plus Outlook, iCloud and
        any shared or family calendar you add, then shows people only the times you&apos;re free. Nobody sees event
        details, and nobody can book over a family commitment you forgot to copy to your work calendar.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I share a Google Calendar from the iPhone Calendar app?</h3>
      <p>
        No. Apple&apos;s Calendar app only shares iCloud calendars. Use the Google Calendar app or a web browser to
        share a Google calendar.
      </p>
      <h3>Why can&apos;t the person I shared with see my calendar?</h3>
      <p>
        Check the email address is right, ask them to look in spam, and make sure they tapped the link in the email.
        Removing and re-adding them sends a fresh invite.
      </p>
      <h3>Can I stop sharing later?</h3>
      <p>
        Yes. Open the same calendar settings, find the person under &ldquo;Shared with&rdquo; and remove them.
      </p>
      <p>
        Want people to book your free time without seeing your calendar? <Link href="/#start">Try TimeIQ free</Link>.
      </p>
    </>
  ),
};
