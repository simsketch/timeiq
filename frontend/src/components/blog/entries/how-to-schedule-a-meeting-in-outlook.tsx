import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "how-to-schedule-a-meeting-in-outlook",
  title: "How to schedule a meeting in Outlook (new, classic and web)",
  description:
    "How to schedule a meeting in Outlook step by step: new Outlook, Outlook on the web, classic Outlook and mobile, plus the Scheduling Assistant and Teams links.",
  date: "2026-12-04",
  minutes: 4,
  keyword: "how to schedule a meeting in outlook",
  image: "/blog/how-to-schedule-a-meeting-in-outlook.webp",
  imageAlt:
    "An illustrated desktop calendar with a new meeting window open, attendee avatars lined up and a free time slot highlighted.",
  body: (
    <>
      <p>
        Here&apos;s how to schedule a meeting in Outlook in the quickest way: open your calendar, select{" "}
        <strong>New Event</strong> (or <strong>New Meeting</strong> in classic Outlook), add a title and attendees,
        pick a time and select <strong>Send</strong>. Everyone you invite gets an email they can accept or decline,
        and the meeting appears on their calendar.
      </p>
      <p>
        The exact buttons depend on which Outlook you use. Below are the steps for new Outlook for Windows, Outlook
        on the web, classic Outlook for Windows and the Outlook mobile app, based on Microsoft&apos;s own help pages.
        If the steps for new Outlook don&apos;t match your screen, you&apos;re probably on classic Outlook.
      </p>

      <h2>Schedule a meeting in new Outlook for Windows</h2>
      <ol>
        <li>
          Go to your calendar and select <strong>New Event</strong>.
        </li>
        <li>
          Add a title, then select <strong>Invite attendees</strong> and type the names or email addresses of the
          people you want to invite.
        </li>
        <li>
          To check when people are free, open the <strong>Scheduling Assistant</strong> tab. Use{" "}
          <strong>Add required attendee</strong> or <strong>Add optional attendee</strong> if you want to mark who
          must be there.
        </li>
        <li>
          Pick one of the suggested time slots, or enter the date and times yourself on the Event tab.
        </li>
        <li>
          Add a location. If you want a Teams call, turn on the <strong>Teams meeting</strong> toggle next to the
          title.
        </li>
        <li>
          Select <strong>Send</strong>.
        </li>
      </ol>
      <p>
        For a meeting that repeats, select <strong>Recurring</strong> before sending, choose how often it repeats in
        the Repeat window, select <strong>Save</strong>, then <strong>Send</strong>.
      </p>

      <h2>Schedule a meeting in Outlook on the web</h2>
      <p>Outlook on the web works almost the same way as new Outlook.</p>
      <ol>
        <li>
          Open your calendar and select <strong>New Event</strong>, then <strong>Event</strong>.
        </li>
        <li>
          Add a title and select <strong>Invite attendees</strong>.
        </li>
        <li>
          Use the <strong>Scheduling Assistant</strong> to see people&apos;s free and busy time, and pick a suggested
          slot or set your own.
        </li>
        <li>Add a location and turn on the Teams meeting toggle if you need a video link.</li>
        <li>
          Select <strong>Send</strong>.
        </li>
      </ol>
      <p>
        Microsoft notes that new Outlook can also show each attendee&apos;s time zone in the Scheduling Assistant,
        which helps a lot when you&apos;re inviting people abroad.
      </p>

      <h2>Schedule a meeting in classic Outlook for Windows</h2>
      <ol>
        <li>
          Go to your calendar and select <strong>New Meeting</strong>.
        </li>
        <li>
          Add attendees on the <strong>To</strong> line, or open the <strong>Scheduling Assistant</strong> to add them
          and mark each one as required or optional.
        </li>
        <li>Enter a subject, start and end times, and a location.</li>
        <li>
          For a repeating meeting, select <strong>Recurrence</strong> on the Meeting tab, choose a pattern and select{" "}
          <strong>OK</strong>.
        </li>
        <li>
          Select <strong>Send</strong>.
        </li>
      </ol>
      <p>
        To add a Teams link in classic Outlook, Microsoft&apos;s steps say to open the dropdown next to{" "}
        <strong>Teams Meeting</strong> on the Meeting tab and choose <strong>Schedule meeting</strong>. If that
        button is missing, the Teams add-in may not be installed or enabled for your account.
      </p>

      <h2>Schedule a meeting from the Outlook mobile app</h2>
      <ol>
        <li>
          Tap <strong>Calendar</strong>, then tap <strong>New Event</strong>.
        </li>
        <li>Enter a title, the time and the people you want to invite.</li>
        <li>
          Turn on the <strong>Teams Meeting</strong> toggle if you want a video link.
        </li>
        <li>
          Tap <strong>Save</strong> to send the invites.
        </li>
      </ol>

      <h2>Tips for meetings people actually accept</h2>
      <ul>
        <li>
          <strong>Check free and busy time first.</strong> The Scheduling Assistant only shows calendars inside your
          organization, or people who share their free/busy with you. For outside guests, offer a few times instead
          of guessing.
        </li>
        <li>
          <strong>Send it early.</strong> Busy calendars fill up fast. Sending an invite a few days ahead gives
          people room to accept, propose a new time or forward it to someone better placed to attend, rather than
          scrambling the same morning.
        </li>
        <li>
          <strong>Mark optional attendees.</strong> It tells people they can skip without causing a problem.
        </li>
        <li>
          <strong>Write the purpose in the invite.</strong> One or two lines on what the meeting is for and what you
          want to decide.
        </li>
        <li>
          <strong>Keep it short.</strong> A 25-minute meeting gives people time to get to the next one. Our{" "}
          <Link href="/tools/meeting-cost">meeting cost calculator</Link> is a useful nudge when the invite list
          grows.
        </li>
        <li>
          <strong>Mind time zones.</strong> Outlook shows the meeting in each attendee&apos;s local time, but you
          still need to pick a time that&apos;s reasonable for everyone. The{" "}
          <Link href="/tools/time-zone-overlap">time zone overlap tool</Link> shows the hours that work.
        </li>
      </ul>

      <h2>Scheduling with people outside your company</h2>
      <p>
        Outlook is great for inviting coworkers, because it can see their calendars. With clients, friends or
        anyone at another company, you&apos;re back to emailing &ldquo;does Tuesday at 3 work?&rdquo;. That&apos;s
        where a booking link or an assistant helps.
      </p>
      <p>
        TimeIQ connects to Outlook and Microsoft 365, Google, and any calendar with an <code>.ics</code> link, so it
        sees your whole week. Send people your booking link, or CC <code>agent@timeiq.app</code> on the email thread
        and it replies with times that work for everyone. It doesn&apos;t create Teams links for you, so paste your
        own meeting link into the event type. Your first 7 meetings are free.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Why can&apos;t I see the Scheduling Assistant in Outlook?</h3>
      <p>
        It depends on your account and your version of Outlook. It&apos;s built around work or school Microsoft 365
        accounts, where Outlook can read coworkers&apos; free and busy time. Also check whether you&apos;re using new
        or classic Outlook, since it sits in a different place in each.
      </p>
      <h3>How do I schedule a recurring meeting in Outlook?</h3>
      <p>
        In new Outlook and on the web, select Recurring while creating the event. In classic Outlook, select
        Recurrence on the Meeting tab. Then pick the pattern and send.
      </p>
      <h3>Can I remove the Teams link after sending the invite?</h3>
      <p>
        Microsoft says you can turn the Teams link off while you create the meeting, but not after you send the
        invitation. If you need to, cancel and send a new invite.
      </p>
      <p>
        Scheduling with people outside Outlook? <Link href="/#start">Try TimeIQ free</Link>.
      </p>
    </>
  ),
};
