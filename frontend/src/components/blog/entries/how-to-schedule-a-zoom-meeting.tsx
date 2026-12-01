import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "how-to-schedule-a-zoom-meeting",
  title: "How to schedule a meeting in Zoom (app, web and phone)",
  description:
    "How to schedule a meeting in Zoom from the Zoom Workplace app, the web portal or your phone, which settings to pick, and how to get the invite to your guests.",
  date: "2026-12-11",
  minutes: 4,
  keyword: "how to schedule a meeting in zoom",
  image: "/blog/how-to-schedule-a-zoom-meeting.webp",
  imageAlt:
    "An illustrated laptop with a video meeting grid, a calendar card pinned beside it, and an envelope carrying the invite.",
  body: (
    <>
      <p>
        Here&apos;s how to schedule a meeting in Zoom: open the Zoom Workplace app, go to the <strong>Home</strong> tab
        and click <strong>Schedule</strong>. Enter a topic, date and time, add invitees if you like, choose your
        meeting options and click <strong>Save</strong>. Zoom creates a join link you can send by calendar invite or
        paste into an email.
      </p>
      <p>
        The steps are similar on the web and on your phone, with a couple of differences worth knowing. These match
        Zoom&apos;s support article as of December 2026. Zoom moves buttons around between versions, so if a label
        looks different, look for the same word nearby or use the web portal, which changes less often.
      </p>

      <h2>Schedule a Zoom meeting in the Zoom Workplace desktop app</h2>
      <ol>
        <li>Sign in to the Zoom Workplace app on Windows, macOS or Linux.</li>
        <li>
          Click the <strong>Home</strong> tab (or <strong>More</strong>, then <strong>Home</strong>), then click{" "}
          <strong>Schedule</strong>.
        </li>
        <li>Enter a topic, then set the date, time and duration.</li>
        <li>Optionally add invitees.</li>
        <li>
          Click <strong>Settings</strong> (or <strong>Advanced</strong> on some setups) to choose meeting options such
          as the meeting ID, passcode and waiting room.
        </li>
        <li>Click <strong>Save</strong>.</li>
      </ol>
      <p>
        If your account has calendar integration turned on, the window is called <strong>New event</strong> and Zoom
        asks after you save whether to <strong>Send</strong> the invite, choose <strong>Don&apos;t send</strong>, or go{" "}
        <strong>Back to editing</strong>. You can also start from the <strong>Calendar</strong> tab: click a time slot,
        or use the add icon and choose <strong>Create event</strong>.
      </p>

      <h2>Schedule a Zoom meeting on the web</h2>
      <p>Useful on a shared or work computer where you can&apos;t install the app.</p>
      <ol>
        <li>Sign in at zoom.com.</li>
        <li>Click the Zoom Products icon at the top right, then <strong>Meetings</strong>.</li>
        <li>Click <strong>Schedule a Meeting</strong>.</li>
        <li>Enter a topic, date and time, add invitees if you want, and set your options.</li>
        <li>Click <strong>Save</strong>.</li>
      </ol>
      <p>
        The web portal is also where most advanced options live, including making the meeting repeat. Look for the
        recurring meeting option when you schedule, then pick daily, weekly or monthly and an end date.
      </p>

      <h2>Schedule a Zoom meeting on iPhone or Android</h2>
      <ol>
        <li>Open the Zoom Workplace app and sign in.</li>
        <li>Tap the <strong>Home</strong> tab, then <strong>Schedule</strong>.</li>
        <li>Enter a topic and set the date and time.</li>
        <li>Choose your meeting options.</li>
        <li>Tap <strong>Save</strong>.</li>
      </ol>
      <p>
        On mobile, Zoom generates a new meeting ID by default. Turn on <strong>Use personal meeting ID</strong> if you
        want your permanent room instead.
      </p>

      <h2>Which Zoom meeting settings to choose</h2>
      <ul>
        <li>
          <strong>Meeting ID: Generate Automatically or Personal Meeting ID.</strong> Use an automatic ID for meetings
          with outside guests; it keeps one link from being reused by the wrong people. Your Personal Meeting ID suits
          quick internal calls and regular one-on-ones.
        </li>
        <li>
          <strong>Passcode.</strong> Guests enter it before joining. It&apos;s usually built into the join link, so it
          adds safety without extra hassle. Your admin may set the rules for it.
        </li>
        <li>
          <strong>Waiting room.</strong> Guests wait until you admit them. Good for client calls, interviews and
          anything where people arrive at different times.
        </li>
        <li>
          <strong>Video and audio.</strong> Decide whether host and participant video start on or off. Starting with
          video off is kinder for early or late time slots.
        </li>
      </ul>

      <h2>How to send the Zoom invite</h2>
      <p>You have three easy options:</p>
      <ol>
        <li>
          <strong>Let Zoom send it.</strong> With calendar integration on (Zoom Calendar, Google, Office 365 or
          Exchange), adding invitees and clicking Send emails a proper calendar invite.
        </li>
        <li>
          <strong>Use your calendar&apos;s add-on.</strong> Zoom offers an Outlook add-in and a Google Calendar
          extension, so you can add a Zoom link while creating an event in your normal calendar.
        </li>
        <li>
          <strong>Copy and paste.</strong> Open the meeting in the app or web portal, copy the invitation text and paste
          it into an email or calendar event.
        </li>
      </ol>
      <p>
        If your guests are in other countries, put the time zone in the subject line. Our{" "}
        <Link href="/tools/time-zone-overlap">time zone overlap tool</Link> helps you pick an hour that isn&apos;t
        midnight for someone.
      </p>

      <h3>A good Zoom invite includes</h3>
      <ul>
        <li>A specific topic, such as &ldquo;Review homepage draft&rdquo;, so people know why they&apos;re coming.</li>
        <li>The date and time with the time zone written out.</li>
        <li>The join link, plus the meeting ID and passcode for anyone joining by phone.</li>
        <li>A two or three line agenda and anything to read beforehand.</li>
      </ul>

      <h2>Skip the &ldquo;what time works?&rdquo; emails</h2>
      <p>
        Creating the Zoom meeting takes a minute. Agreeing on a time often takes a day of replies. A booking link lets
        the other person choose a slot you&apos;re actually free, and the Zoom link goes out with the confirmation.
      </p>
      <p>
        With <Link href="/">TimeIQ</Link>, you paste your Zoom link into your booking page once, and every confirmation
        includes it. TimeIQ doesn&apos;t generate a fresh Zoom link per meeting, so use a link you&apos;re happy to
        reuse, ideally with a waiting room on. In return, the booking page checks every calendar you connect, Google,
        Outlook, iCloud or any iCal feed, so nobody books you over another commitment. For more options, see our list
        of <Link href="/blog/calendly-alternatives">Calendly alternatives</Link>.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I schedule a Zoom meeting for someone else?</h3>
      <p>
        Yes, if they give you scheduling privilege in their Zoom settings. You then pick their name from a
        &ldquo;schedule for&rdquo; option while scheduling.
      </p>
      <h3>Do I need a paid Zoom plan to schedule meetings?</h3>
      <p>
        No. Free accounts can schedule meetings, though Zoom limits how long some free meetings can run. Check
        Zoom&apos;s pricing page for the current limit.
      </p>
      <h3>Why doesn&apos;t my Zoom meeting show in my calendar?</h3>
      <p>
        Calendar integration is probably off. Turn it on in the app, use the Outlook add-in or Google Calendar
        extension, or paste the invite into a calendar event yourself.
      </p>
      <p>
        Let people book your Zoom calls without the back-and-forth. <Link href="/#start">Start free with TimeIQ</Link>.
      </p>
    </>
  ),
};
