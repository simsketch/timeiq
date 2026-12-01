import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "how-to-schedule-a-meeting",
  title: "How to schedule a meeting people actually show up to",
  description:
    "How to schedule a meeting in seven steps: pick the right people and length, find a time without email ping-pong, and send an invite with everything in it.",
  date: "2026-12-18",
  minutes: 4,
  keyword: "how to schedule a meeting",
  image: "/blog/how-to-schedule-a-meeting.webp",
  imageAlt:
    "Illustration of a calendar invite card with a title, time, video link and short agenda, surrounded by small avatars accepting it.",
  body: (
    <>
      <p>
        Here is how to schedule a meeting in short: decide what the meeting is for, invite only the people who need to
        be there, find a time everyone has free, and send a calendar invite with the time, the video link or address,
        and a two-line agenda. Most meetings that go wrong skip one of those, usually the agenda or the time zone check.
      </p>
      <p>
        The steps below work whether you use Google Calendar, Outlook, Teams or Zoom, with app-specific guides linked
        along the way.
      </p>

      <h2>1. Decide the purpose, people and length</h2>
      <p>
        Write down the outcome you want in one sentence: &ldquo;Agree on the launch date,&rdquo; &ldquo;Walk Ana through
        the new invoice process.&rdquo; If the outcome is just sharing information, an email or a short recorded video
        might do. If it needs a decision, discussion or a relationship, schedule it.
      </p>
      <p>
        Meetings are more expensive than they look. Six people for an hour adds up quickly, and our{" "}
        <Link href="/tools/meeting-cost">meeting cost calculator</Link> shows the real number.
      </p>

      <p>Once you know it&apos;s worth a meeting, keep it small and short:</p>
      <ul>
        <li>
          <strong>Invite decision makers and doers.</strong> Everyone else can get the notes. Mark people as optional
          when your calendar app allows it.
        </li>
        <li>
          <strong>Default short.</strong> Try 25 minutes instead of 30, or 50 instead of 60. The gap gives people time
          to get to their next call.
        </li>
        <li>
          <strong>Pick the format.</strong> Video, phone or in person. Decide now so the invite can include the link or
          address.
        </li>
      </ul>

      <h2>2. Find a time that works</h2>
      <p>This is where most of the effort goes. Pick the method that fits the group:</p>
      <ul>
        <li>
          <strong>Coworkers on the same system:</strong> check their free/busy in your calendar. In Google Calendar, use{" "}
          <strong>Search for people</strong> on the left to see colleagues&apos; calendars side by side. Outlook and
          Teams have a scheduling assistant that does the same.
        </li>
        <li>
          <strong>One outside person:</strong> send a booking link so they pick a slot themselves, or offer two or three
          specific times in their time zone.
        </li>
        <li>
          <strong>A big outside group:</strong> a poll tool such as Doodle lets everyone vote on options.
        </li>
        <li>
          <strong>Across time zones:</strong> check the overlap before proposing anything. The free{" "}
          <Link href="/tools/time-zone-overlap">time zone overlap tool</Link> shows the hours that are reasonable for
          everyone.
        </li>
      </ul>

      <h2>3. Send the invite (how to schedule a meeting in Google Calendar)</h2>
      <p>The steps are similar in every calendar app. In Google Calendar on a computer:</p>
      <ol>
        <li>
          Click <strong>Create</strong> at the top left, then <strong>Event</strong>, or click an empty time slot.
        </li>
        <li>Add a clear title: the topic and, for external meetings, both company names.</li>
        <li>Set the date and time, and add guests by email.</li>
        <li>Add the location, or add a video link. Google Meet can be added from the event; for Zoom or Teams, paste your link.</li>
        <li>Put the agenda in the description.</li>
        <li>Click <strong>Save</strong>, and choose to send invitations when asked.</li>
      </ol>
      <p>
        Using something else? We have step-by-step guides for{" "}
        <Link href="/blog/how-to-schedule-a-meeting-in-outlook">Outlook</Link>,{" "}
        <Link href="/blog/how-to-schedule-a-meeting-in-teams">Microsoft Teams</Link> and{" "}
        <Link href="/blog/how-to-schedule-a-zoom-meeting">Zoom</Link>.
      </p>

      <h2>4. Write an invite people can act on</h2>
      <p>A good invite answers every question before anyone has to ask:</p>
      <ul>
        <li><strong>Why:</strong> the outcome in one sentence.</li>
        <li><strong>Agenda:</strong> two to four bullet points, with who leads each.</li>
        <li><strong>Prep:</strong> a link to the doc to read first, if any.</li>
        <li><strong>Where:</strong> the video link or full address, plus a phone number if the connection fails.</li>
      </ul>
      <p>
        Send it at least a day ahead when you can, and for anything early in the morning, two days ahead so it&apos;s seen
        before the day starts.
      </p>

      <h2>5. Remind, run and follow up</h2>
      <ol>
        <li>
          <strong>Reminders:</strong> calendar notifications cover colleagues. For clients, an email reminder the day
          before cuts no-shows.
        </li>
        <li><strong>Start on time</strong> and restate the outcome in the first minute.</li>
        <li>
          <strong>End with owners:</strong> each next step gets a name and a date.
        </li>
        <li>
          <strong>Send notes the same day</strong>, in a reply to the invite thread so everything stays together.
        </li>
        <li>
          <strong>Reschedule kindly:</strong> if you need to move it, propose new times in the same message instead of
          just cancelling.
        </li>
      </ol>

      <p>
        One more habit worth building: after a recurring meeting has run for a month, ask whether it still needs the
        same people and the same length. Cutting a weekly hour to 30 minutes, or dropping it to every other week, gives
        everyone time back without anyone having to say no.
      </p>

      <h2>A faster way when you schedule a lot</h2>
      <p>
        If finding times eats your week, hand the back-and-forth to an assistant. With TimeIQ you can type or say
        &ldquo;45 minutes with Jordan and Lee next week, afternoons&rdquo; and it checks your calendars, finds a time,
        books it and sends the invites. On email, CC agent@timeiq.app and it replies with times that work for everyone.
        It checks every calendar you connect, including iCloud and shared calendars, so it won&apos;t offer a slot that
        clashes with something personal. It doesn&apos;t create video links, so you add your usual Zoom or Meet link.
        Your first 7 meetings are free.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>How far in advance should I schedule a meeting?</h3>
      <p>
        For internal meetings, one to two days is usually enough. For clients, partners or anything with prep, aim for a
        week. Very senior people often need more.
      </p>
      <h3>What&apos;s the best time of day to schedule a meeting?</h3>
      <p>
        Mid-morning and early afternoon tend to work best, avoiding the first and last hour of the day. Across time
        zones, the overlap matters more than the clock.
      </p>
      <h3>How do I politely ask someone to schedule a meeting?</h3>
      <p>
        State the purpose and length, then make it easy: &ldquo;Could we find 30 minutes next week to agree on the
        budget? Here&apos;s my booking link, or let me know a time that suits you.&rdquo;
      </p>
      <p>
        Ready to skip the back-and-forth? <Link href="/#start">Start free with TimeIQ</Link>.
      </p>
    </>
  ),
};
