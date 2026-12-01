import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "time-zone-meeting-planner",
  title: "Time zone meeting planner: find a time that works everywhere",
  description:
    "Use a time zone meeting planner to find overlapping hours, set up Google Calendar for other zones and send invites that show the right local time.",
  date: "2026-12-06",
  minutes: 4,
  keyword: "time zone meeting planner",
  image: "/blog/time-zone-meeting-planner.webp",
  imageAlt:
    "An illustrated row of three clocks showing different city times above a calendar, with one shared hour glowing where they overlap.",
  body: (
    <>
      <p>
        A time zone meeting planner shows the working hours of each person side by side, so you can spot the window
        where everyone is awake and at their desk. Pick a time inside that overlap, send the invite from a calendar
        that converts it to each person&apos;s local time, and you avoid the classic mistake of booking someone at 3
        in the morning.
      </p>
      <p>
        This guide walks through how to find that overlap, how to set up Google Calendar to show other time zones,
        and a few habits that make cross-border meetings feel fair to everyone.
      </p>

      <h2>How to use a time zone meeting planner</h2>
      <p>
        You can do this with any planner, including our free{" "}
        <Link href="/tools/time-zone-overlap">time zone overlap tool</Link>. The steps are the same:
      </p>
      <ol>
        <li>
          <strong>Add each location.</strong> Use the city each person actually works from, rather than their
          company&apos;s head office.
        </li>
        <li>
          <strong>Set real working hours.</strong> Not everyone works 9 to 5. Ask, and include early starts or late
          finishes people are happy with.
        </li>
        <li>
          <strong>Find the overlap.</strong> Look for the hours shared by everyone. With two nearby zones this might
          be most of the day. With three far-apart zones it might be one hour, or none.
        </li>
        <li>
          <strong>Pick a time inside the overlap.</strong> Prefer the middle of the window, so nobody is on their
          very first or last minute of the day.
        </li>
        <li>
          <strong>Check the date.</strong> For zones far apart, your Tuesday afternoon may be someone else&apos;s
          Wednesday morning. Confirm the day as well as the hour.
        </li>
      </ol>

      <h2>Watch out for daylight saving changes</h2>
      <p>
        Daylight saving time causes more missed meetings than anything else. Countries that use it change their
        clocks on different dates, and many places don&apos;t change at all. For a few weeks each spring and autumn,
        the gap between two cities can shift by an hour.
      </p>
      <ul>
        <li>For recurring meetings, recheck the time in the weeks around a clock change.</li>
        <li>Always schedule in a calendar app, which applies the rules for you, rather than doing the math by hand.</li>
        <li>
          For a series that crosses a clock change, decide in advance whose local time the meeting should follow,
          and tell everyone. Otherwise half the group may turn up an hour early or late for a few weeks.
        </li>
        <li>When you write a time in an email, include the time zone or city, like &ldquo;3pm London&rdquo;.</li>
      </ul>

      <h2>Set up Google Calendar for meetings across time zones</h2>
      <p>Google Calendar on a computer has three settings that help, according to Google&apos;s help pages.</p>
      <h3>Show a second time zone</h3>
      <ol>
        <li>Open Google Calendar on your computer.</li>
        <li>
          At the top right, open <strong>Settings</strong>.
        </li>
        <li>
          Under <strong>General</strong>, click <strong>Time zone</strong>.
        </li>
        <li>
          Check <strong>Show additional time zones</strong>, then choose your secondary time zone.
        </li>
      </ol>
      <h3>Add a world clock</h3>
      <p>
        In Settings, find the <strong>World clock</strong> section, click <strong>Show world clock</strong>, then{" "}
        <strong>Add time zone</strong> and search for a city.
      </p>
      <h3>Create an event in another time zone</h3>
      <ol>
        <li>
          Click <strong>Create</strong>, then <strong>Create event</strong>, then <strong>More options</strong>.
        </li>
        <li>
          Next to the event time, click <strong>Time zone</strong> and search for the city.
        </li>
        <li>
          If the start and end are in different zones, for example a flight, check{" "}
          <strong>Use separate start and end time zones</strong>.
        </li>
        <li>Click OK, add your details and save.</li>
      </ol>
      <p>
        Outlook users get similar help: in new Outlook, Microsoft says the Scheduling Assistant can show attendee
        time zones. Our guide on{" "}
        <Link href="/blog/how-to-schedule-a-meeting-in-outlook">how to schedule a meeting in Outlook</Link> has the
        full steps.
      </p>

      <h2>Make cross-time-zone meetings fair</h2>
      <p>When the overlap is small, someone usually has to stretch. A few ways to keep it fair:</p>
      <ul>
        <li>
          <strong>Rotate the awkward slot.</strong> For a weekly meeting, alternate between a time that suits one
          region and a time that suits the other.
        </li>
        <li>
          <strong>Keep it short.</strong> An early or late call is easier to accept when it&apos;s 25 minutes
          instead of an hour.
        </li>
        <li>
          <strong>Go async when you can.</strong> Status updates often work fine as a written note or a short video,
          leaving live time for real decisions.
        </li>
        <li>
          <strong>Record or summarize.</strong> If someone can&apos;t make the only workable slot, send notes so they
          aren&apos;t left behind.
        </li>
      </ul>

      <h2>Let people book in their own time zone</h2>
      <p>
        For meetings with clients or people outside your team, the simplest planner is a booking link. Most booking
        pages detect the visitor&apos;s time zone and show your free slots in their local time, so nobody has to
        convert anything.
      </p>
      <p>
        TimeIQ works this way. Your booking link checks every calendar you connect, from Google and Outlook to iCloud
        and other <code>.ics</code> calendars, and you can set a minimum notice and booking horizon so late-night
        bookings don&apos;t sneak in. If the meeting started in email, CC <code>agent@timeiq.app</code> and it replies
        with times that work for everyone on the thread. The first 7 meetings are free.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>What is the best time for a meeting between the US and Europe?</h3>
      <p>
        Mid-morning on the US East Coast usually lands in the afternoon in most of Europe. For the US West Coast, the
        overlap is much smaller, often just early morning in California.
      </p>
      <h3>How do I send an invite that shows everyone their local time?</h3>
      <p>
        Create the event in a calendar app like Google Calendar or Outlook and invite people from there. Their own
        calendar converts the time to their zone automatically.
      </p>
      <h3>What if there&apos;s no overlap in working hours?</h3>
      <p>
        Rotate who takes the early or late slot, split the meeting into two regional sessions, or handle the update in
        writing.
      </p>
      <p>
        Want people to book you in their own time zone?{" "}
        <Link href="/#start">Set up your TimeIQ link for free</Link>.
      </p>
    </>
  ),
};
