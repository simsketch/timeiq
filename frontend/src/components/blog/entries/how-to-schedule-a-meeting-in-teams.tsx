import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "how-to-schedule-a-meeting-in-teams",
  title: "How to schedule a meeting in Teams (desktop, chat and mobile)",
  description:
    "How to schedule a meeting in Teams from the calendar, a chat, a channel or your phone, plus how to check availability and invite people outside your company.",
  date: "2026-12-08",
  minutes: 4,
  keyword: "how to schedule a meeting in teams",
  image: "/blog/how-to-schedule-a-meeting-in-teams.webp",
  imageAlt:
    "An illustrated laptop showing a weekly calendar with a purple video meeting block and small avatars of invited colleagues.",
  body: (
    <>
      <p>
        Here&apos;s how to schedule a meeting in Teams: open <strong>Calendar</strong>, select{" "}
        <strong>New</strong> (or click an empty time slot), add a title and attendees, make sure the{" "}
        <strong>Teams meeting</strong> toggle is on, and select <strong>Save</strong> or <strong>Send</strong>.
        Everyone gets an invite with a join link, and the meeting lands in their Outlook and Teams calendars.
      </p>
      <p>
        That covers most cases. Below are the step-by-step versions for the desktop and web app, scheduling straight
        from a chat, channel meetings, the mobile app, and a few habits that make Teams meetings easier for everyone.
        Steps match Microsoft&apos;s help pages as of December 2026; if your company runs an older Teams build, a label
        or two may differ.
      </p>

      <h2>Schedule a meeting in Teams from the calendar</h2>
      <p>This works the same in the Teams desktop app and Teams on the web.</p>
      <ol>
        <li>Select <strong>Calendar</strong> in the left rail.</li>
        <li>Select <strong>New</strong>, or click a time slot on the calendar.</li>
        <li>Give the meeting a clear title and set the date, start and end time.</li>
        <li>
          Add people in the <strong>Required attendees</strong> field. For optional guests, select{" "}
          <strong>Response options</strong>, then <strong>Add optional attendees</strong> (in the classic calendar this
          is <strong>Optional +</strong>).
        </li>
        <li>Check that the <strong>Teams meeting</strong> toggle is on, so the invite includes a join link.</li>
        <li>Add an agenda in the details box.</li>
        <li>Select <strong>Save</strong> or <strong>Send</strong>.</li>
      </ol>
      <p>
        To make it repeat, use the repeat option next to the date and time and choose a pattern such as weekly. Put the
        end date in now; open-ended series tend to outlive their purpose.
      </p>

      <h2>Find a time that works with Scheduler</h2>
      <p>
        Before you send, select <strong>Scheduler</strong> in the meeting details. It lays out each attendee&apos;s
        free and busy times side by side for people in your organization, so you can pick a slot nobody has blocked.
        This only sees calendars inside your company&apos;s Microsoft 365. For clients and partners it shows nothing,
        which is where most of the back-and-forth comes from (more on that below).
      </p>

      <h2>Schedule a meeting from a Teams chat</h2>
      <p>
        Handy when a chat turns into &ldquo;let&apos;s just talk about it.&rdquo; Everyone in the chat is added for
        you.
      </p>
      <ol>
        <li>Open <strong>Chat</strong> and go to the conversation.</li>
        <li>Select <strong>More chat options</strong> at the top of the chat.</li>
        <li>Select <strong>Schedule a meeting</strong>.</li>
        <li>Adjust the title, time and attendees.</li>
        <li>Select <strong>Send</strong>.</li>
      </ol>

      <h2>Schedule a channel meeting</h2>
      <p>
        A channel meeting invites the whole team and keeps the meeting chat, recording and notes in the channel, so
        people who missed it can catch up there.
      </p>
      <ol>
        <li>Select <strong>Teams</strong> and pick the team.</li>
        <li>Next to <strong>Meet now</strong>, select the dropdown arrow.</li>
        <li>Select <strong>Schedule a meeting</strong>.</li>
        <li>Add any attendees from outside the team.</li>
        <li>Select <strong>Send</strong>.</li>
      </ol>

      <h2>Schedule a Teams meeting on your phone</h2>
      <ol>
        <li>Open the Teams app and tap <strong>Calendar</strong>.</li>
        <li>Tap <strong>New event</strong>.</li>
        <li>Add a meeting title.</li>
        <li>
          Tap <strong>Add participants</strong> and choose people. To post it to a channel instead, tap{" "}
          <strong>Share to a channel</strong>.
        </li>
        <li>Set the time and any other details.</li>
        <li>Tap <strong>Done</strong>.</li>
      </ol>

      <h3>Change or cancel a meeting later</h3>
      <p>
        Open the meeting from your Teams calendar to edit it. Change the time, attendees or details, then select{" "}
        <strong>Send update</strong> so everyone&apos;s calendar follows. To call it off, open the meeting and choose
        the cancel option; add a short note so people know whether it&apos;s moving or gone for good. For a repeating
        meeting, Teams asks whether you&apos;re changing one occurrence or the whole series, so read that prompt before
        you confirm.
      </p>

      <h2>Inviting people outside your organization</h2>
      <p>
        Type the person&apos;s full email address in the attendees field. They don&apos;t need a Teams account; the
        join link opens in a browser. A few tips:
      </p>
      <ul>
        <li>
          Turn on the lobby setting in <strong>Meeting options</strong> if you want to admit guests yourself.
        </li>
        <li>
          Mention the time zone in the description when guests are abroad. Our{" "}
          <Link href="/tools/time-zone-overlap">time zone overlap tool</Link> shows the hours that suit both sides.
        </li>
        <li>When you edit an existing meeting, select <strong>Send update</strong> so guests get the change.</li>
      </ul>
      <p>
        The hard part with outside guests is the time itself. Scheduler can&apos;t see their calendars, so you end up
        trading emails. A booking link solves this: you send one link, they pick a time you&apos;re actually free.
        With <Link href="/">TimeIQ</Link>, that link checks your Microsoft 365 calendar plus any Google or iCal
        calendars you connect. TimeIQ doesn&apos;t create Teams links automatically; you paste your own meeting link
        into the event type and it goes out with each confirmation. You can also CC agent@timeiq.app on an email
        thread and it replies with times that work for everyone.
      </p>

      <h2>Habits that make Teams meetings better</h2>
      <ul>
        <li>
          <strong>Default to 25 or 50 minutes</strong> so people have a gap before their next call.
        </li>
        <li>
          <strong>Write the outcome in the title</strong>, for example &ldquo;Decide Q1 launch date&rdquo; instead of
          &ldquo;Sync&rdquo;.
        </li>
        <li>
          <strong>Keep the list short.</strong> Mark people as optional when they only need the notes.
        </li>
        <li>
          <strong>Price your recurring meetings.</strong> A weekly hour with eight people adds up fast; run the
          numbers in our <Link href="/tools/meeting-cost">meeting cost calculator</Link>.
        </li>
      </ul>

      <h2>Frequently asked questions</h2>
      <h3>Can I schedule a Teams meeting from Outlook?</h3>
      <p>
        Yes. When you create a meeting in Outlook with a work or school account, add a Teams meeting from the
        meeting&apos;s online meeting option. Our guide to{" "}
        <Link href="/blog/how-to-schedule-a-meeting-in-outlook">scheduling a meeting in Outlook</Link> walks through
        it.
      </p>
      <h3>Why don&apos;t I see the Teams meeting toggle?</h3>
      <p>
        Your administrator controls which meeting features are on. If the toggle or the option to schedule is missing,
        ask your IT team whether meetings are enabled for your account.
      </p>
      <h3>Do guests need the Teams app?</h3>
      <p>No. Guests can join from a browser using the link in the invite.</p>
      <p>
        For meetings with people outside your company, a single booking link saves the back-and-forth.{" "}
        <Link href="/#start">Try TimeIQ free</Link>.
      </p>
    </>
  ),
};
