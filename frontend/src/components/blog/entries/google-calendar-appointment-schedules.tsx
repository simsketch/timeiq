import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "google-calendar-appointment-schedules",
  title: "Google Calendar appointment scheduling: a complete setup guide",
  description:
    "Set up Google Calendar appointment scheduling step by step, see which features are free and which need a paid plan, and know when another tool fits better.",
  date: "2026-12-14",
  minutes: 4,
  keyword: "google calendar appointment scheduling",
  image: "/blog/google-calendar-appointment-schedules.webp",
  imageAlt:
    "Illustration of a laptop showing a weekly calendar with open time slots highlighted, and a phone displaying a simple booking page.",
  body: (
    <>
      <p>
        Google Calendar appointment scheduling lets you publish a booking page where people pick an open slot on your
        calendar, and the appointment lands straight on it. You create it on a computer with{" "}
        <strong>Create</strong>, then <strong>Appointment schedule</strong>, set your hours, and share the link.
      </p>
      <p>
        Every Google account can make one booking page for free. Some features, such as more than one schedule,
        checking several calendars and taking payments, need a Google One or Google Workspace plan. Here is the full
        setup and what each plan includes.
      </p>

      <h2>How to set up Google Calendar appointment scheduling</h2>
      <p>
        You need a computer for this. Google&apos;s help center says appointment schedules can&apos;t be created in the
        Calendar app for Android, iPhone or iPad.
      </p>
      <ol>
        <li>Open Google Calendar in your browser.</li>
        <li>At the top left, click <strong>Create</strong>, then <strong>Appointment schedule</strong>.</li>
        <li>Add a title. Anyone with the booking link will see it, so make it clear, like &ldquo;30-minute intro call&rdquo;.</li>
        <li>Pick an <strong>Appointment duration</strong>, or choose <strong>Custom</strong>.</li>
        <li>
          Under <strong>General availability</strong>, set your weekly hours and time zone. Use{" "}
          <strong>Copy time to all</strong> to apply one day&apos;s hours to the rest of the week.
        </li>
        <li>
          Set the <strong>Scheduling window</strong>: how far ahead people can book and the minimum notice you need.
        </li>
        <li>
          Under <strong>Booked appointment settings</strong>, add <strong>Buffer time</strong> and a{" "}
          <strong>Maximum bookings per day</strong> if you want them.
        </li>
        <li>
          Under <strong>Calendars</strong>, turn on <strong>Check calendars for availability</strong> so busy times are
          hidden.
        </li>
        <li>Click <strong>Next</strong> to set up the booking page.</li>
      </ol>
      <p>
        One gotcha: the default minimum notice is 4 hours, so if you open your booking page right after setting it up,
        today&apos;s slots may be missing. That&apos;s expected.
      </p>

      <h2>Set up the booking page</h2>
      <ol>
        <li>
          Click <strong>Select how and where to meet</strong> and choose <strong>Google Meet video conferencing</strong>,{" "}
          <strong>In-person meeting</strong>, <strong>Phone call</strong>, or{" "}
          <strong>None / to be specified later</strong>. For Zoom or Teams, choose the last option and add your link
          afterward.
        </li>
        <li>Write a short description. It appears on the page, in confirmation emails and in the event.</li>
        <li>
          Review the <strong>Booking form</strong>. First name, last name and email are required. Click{" "}
          <strong>Add an item</strong> for extra questions.
        </li>
        <li>Set up confirmations and reminders. You can send up to 5 reminders, though the email text can&apos;t be edited.</li>
        <li>Click <strong>Save</strong>. Open the schedule from your calendar to share its booking page link or embed it on your website.</li>
      </ol>

      <h2>What&apos;s free and what needs a paid plan</h2>
      <p>
        Google&apos;s comparison page says a personal Google account can create a single booking page. Everything beyond
        that depends on your subscription:
      </p>
      <ul>
        <li>
          <strong>Google One Premium, Google AI Pro and AI Ultra</strong> add more than one appointment schedule,
          automatic email reminders, and checking availability across multiple calendars.
        </li>
        <li>
          <strong>Google Workspace Individual</strong> adds accepting payments (through Stripe) and email verification to
          block spam bookings.
        </li>
        <li>
          <strong>Workspace Business Standard and Plus, Enterprise, Education and Nonprofits</strong> add schedules on
          secondary calendars and up to 20 co-hosts.
        </li>
      </ul>
      <p>
        Plans change, so check{" "}
        <a
          href="https://support.google.com/calendar/answer/16287038?hl=en"
          target="_blank"
          rel="noopener noreferrer"
        >
          Google&apos;s current feature comparison
        </a>{" "}
        before you upgrade for one feature.
      </p>

      <h2>Where Google&apos;s appointment schedules fit well</h2>
      <p>
        If your whole life is in one Google calendar and you need a simple page for office hours, tutoring or intro
        calls, Google&apos;s tool is hard to beat. It&apos;s built in, it adds Meet links for you, and the free version
        covers the basics.
      </p>
      <p>It gets harder when:</p>
      <ul>
        <li>
          <strong>Your busy time lives elsewhere.</strong> On a free account only one calendar is checked. Paid plans can
          check other calendars you own or subscribe to in Google, so an iCloud or Outlook calendar has to be added to
          Google by link first, and those subscriptions can lag by hours.
        </li>
        <li>
          <strong>You want several meeting types</strong> on a free account, since you get one booking page.
        </li>
        <li>
          <strong>You use Zoom or Teams.</strong> You&apos;ll paste the link yourself, either way.
        </li>
        <li>
          <strong>You need team routing</strong> like round robin across a sales team. Tools such as Calendly and Cal.com
          are built for that. Our <Link href="/compare">comparison of Calendly alternatives</Link> lays out who does
          what.
        </li>
      </ul>

      <h2>An option when you use more than one calendar</h2>
      <p>
        TimeIQ gives you one booking link that checks every calendar you connect: Google, Outlook or Microsoft 365, and
        any calendar with an iCal link, including iCloud and shared family calendars. It has buffers, minimum notice,
        daily limits and a booking window like Google&apos;s, plus paid bookings through Stripe and an assistant that
        books for you when you type or say something like &ldquo;coffee with Priya next Tuesday.&rdquo; Like Google, it
        doesn&apos;t create video links on its own, so you paste your own Zoom or Meet link. The first 7 meetings are
        free, then it&apos;s $19 a year for founding members.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Is Google Calendar appointment scheduling free?</h3>
      <p>
        Yes, for one booking page on a personal Google account. More schedules, multi-calendar checks and payments need
        a Google One or Workspace plan.
      </p>
      <h3>Can I create an appointment schedule on my phone?</h3>
      <p>
        No. Google says you need a computer to create one. Once it exists, people can book from any device, and the
        appointments show up in the Calendar app.
      </p>
      <h3>Can people book a Zoom or Teams meeting through it?</h3>
      <p>
        Only Google Meet links are added automatically. For Zoom or Teams, choose{" "}
        <strong>None / to be specified later</strong> and add your meeting link to the description or the event.
      </p>
      <p>
        Want to see how much those booked meetings cost your team? Try the free{" "}
        <Link href="/tools/meeting-cost">meeting cost calculator</Link>.
      </p>
    </>
  ),
};
