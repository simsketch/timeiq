import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "double-booked-how-to-stop",
  title: "Double booked again? How to stop it for good",
  description:
    "Why you keep getting double booked and how to stop it: connect every calendar, block personal time, add buffers and use one booking link that checks them all.",
  date: "2026-12-02",
  minutes: 4,
  keyword: "double booked",
  image: "/blog/double-booked-how-to-stop.webp",
  imageAlt:
    "An illustrated calendar with two overlapping meeting blocks in the same slot, one being gently moved to a free afternoon.",
  body: (
    <>
      <p>
        Getting double booked usually comes down to one thing: the place where people book you can&apos;t see all of
        your calendars. Your work calendar says Tuesday at 2 is free, your family calendar says it&apos;s the school
        pickup, and whoever checks first wins. The fix is to give every booking path the full picture, then add a
        little breathing room around your meetings.
      </p>
      <p>
        This guide covers why double bookings happen, how to connect the calendars that usually get missed, and the
        small settings that keep your week from filling up wall to wall.
      </p>

      <h2>Why you keep getting double booked</h2>
      <p>Most clashes come from a handful of common gaps:</p>
      <ul>
        <li>
          <strong>Calendars that live in different places.</strong> Work in Outlook, personal in Google, family in
          iCloud, a school or club schedule from a link. Each one only knows about itself.
        </li>
        <li>
          <strong>A booking page that checks one calendar.</strong> Many scheduling tools connect one calendar on
          free plans and only a few on paid plans. The calendar it can&apos;t see is the one that bites you.
        </li>
        <li>
          <strong>Events you never wrote down.</strong> Travel time, lunch, the dentist. If it isn&apos;t on a
          calendar, nobody can avoid it.
        </li>
        <li>
          <strong>Booking by email and by link at the same time.</strong> You offer Thursday at 10 in an email
          thread, and an hour later someone grabs the same slot from your link.
        </li>
        <li>
          <strong>Events marked as free.</strong> All-day events and some imported events show as &ldquo;free&rdquo;
          by default, so tools that check busy time ignore them.
        </li>
      </ul>

      <h2>Step 1: Get every calendar in one view</h2>
      <p>
        Start by listing every calendar you actually live by: work, personal, family, a partner&apos;s shared
        calendar, kids&apos; school, a side project. Then make sure you can see them all in one app. On an iPhone,
        that means adding each account in Settings. Our guide on{" "}
        <Link href="/blog/how-to-sync-calendars-on-iphone">how to sync calendars on iPhone</Link> walks through
        Google, Outlook and iCloud step by step.
      </p>
      <p>
        For calendars that don&apos;t have an account you can sign in to, like a school term calendar or a team
        fixture list, look for an <code>.ics</code> link. Most calendar apps can subscribe to one and keep it up to
        date. If you&apos;re not sure what that is, see{" "}
        <Link href="/blog/what-is-an-ics-calendar-link">what an ICS calendar link is</Link>.
      </p>

      <h2>Step 2: Make sure your booking tool checks all of them</h2>
      <p>
        Seeing everything yourself helps, but it won&apos;t stop someone else from booking a clash through your
        link. Open the settings of whichever scheduling tool you use and check which calendars it reads for
        conflicts.
      </p>
      <ol>
        <li>Find the section usually called connected calendars or conflict checking.</li>
        <li>Compare the list against the calendars you wrote down in step 1.</li>
        <li>Connect anything missing. If your plan won&apos;t allow more calendars, note which ones are left out.</li>
        <li>Book a test meeting during a time that is only busy on a less-used calendar, and confirm the tool hides it.</li>
      </ol>
      <p>
        If your tool can&apos;t read a calendar directly, a common workaround is to mirror or subscribe to it inside
        a calendar the tool can read. Be aware that subscribed calendars in Google and Outlook can take hours to
        refresh, so very recent changes may still slip through.
      </p>

      <h2>Step 3: Block the time that isn&apos;t on any calendar</h2>
      <p>The meetings you forget to write down are just as real as the ones you remember. A few habits help:</p>
      <ul>
        <li>Add recurring blocks for lunch, school runs, workouts and focus time, and mark them as busy.</li>
        <li>Add travel time as its own event before in-person meetings.</li>
        <li>Check that all-day events you care about, like a day off, are set to busy rather than free.</li>
        <li>Set your working hours in your booking tool so nobody can grab 7am or 9pm.</li>
      </ul>

      <h2>Step 4: Add buffers and limits</h2>
      <p>
        Back-to-back meetings are technically not double bookings, but they cause the same problem: you&apos;re late
        for the next one. Most booking tools let you set:
      </p>
      <ul>
        <li>
          <strong>Buffers</strong> before and after each meeting, so a call that runs over doesn&apos;t eat into the
          next one.
        </li>
        <li>
          <strong>Minimum notice</strong>, so nobody books you for 20 minutes from now.
        </li>
        <li>
          <strong>A daily limit</strong> on how many meetings can be booked in one day.
        </li>
        <li>
          <strong>A booking horizon</strong>, so people can&apos;t book months ahead into a week you haven&apos;t
          planned yet.
        </li>
      </ul>
      <p>
        Not sure how many meetings a week your schedule can really hold? The{" "}
        <Link href="/tools/booking-capacity">booking capacity calculator</Link> gives you a quick number to work
        from.
      </p>

      <h2>How TimeIQ keeps you from being double booked</h2>
      <p>
        TimeIQ gives you one booking link that checks every calendar you connect: Google, Outlook and Microsoft 365,
        plus any calendar with an <code>.ics</code> link, including iCloud, shared, family and school calendars.
        There&apos;s no cap on how many you connect. It also supports buffers, minimum notice, daily limits and a
        booking horizon.
      </p>
      <p>
        It helps with the email side too. CC <code>agent@timeiq.app</code> on a thread and it replies with times that
        work, using the same calendars your booking link checks. Or ask the in-app assistant something like
        &ldquo;lunch with Sam Friday&rdquo; and it finds a free time and sends the invite. The first 7 meetings are
        free, no card needed.
      </p>
      <p>
        It isn&apos;t built for teams yet. If you need round robin across several people or routing forms, a
        team-focused tool will fit better.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>What does double booked mean?</h3>
      <p>
        Being double booked means two events are scheduled for you at the same time, so you can only attend one of
        them. It usually happens when bookings are made from calendars that can&apos;t see each other.
      </p>
      <h3>What should I do if I&apos;m already double booked?</h3>
      <p>
        Decide which meeting is harder to move, then message the other person quickly with two or three new times.
        A short apology and a concrete offer is better than a vague &ldquo;can we reschedule?&rdquo;
      </p>
      <h3>Can Google Calendar stop double bookings on its own?</h3>
      <p>
        Google Calendar shows clashes inside the calendars it can see, but it can&apos;t stop someone booking you
        through another tool or an email thread. That needs a booking tool that checks every calendar you use.
      </p>
      <p>
        Want one link that checks all your calendars at once? <Link href="/#start">Start with TimeIQ for free</Link>.
      </p>
    </>
  ),
};
