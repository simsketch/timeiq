import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "sync-google-calendar-with-another-person",
  title: "How to sync Google Calendar with another person",
  description:
    "Sync Google Calendar with another person by sharing your calendar, adding theirs, or creating a shared calendar you both edit. Step-by-step, with permissions.",
  date: "2026-12-28",
  minutes: 4,
  keyword: "sync google calendar with another person",
  image: "/blog/sync-google-calendar-with-another-person.webp",
  imageAlt:
    "Two illustrated phones side by side showing the same colorful calendar, linked by a curved line between them.",
  body: (
    <>
      <p>
        To sync Google Calendar with another person, share your calendar with them from{" "}
        <strong>Settings and sharing</strong>, pick how much they can see or change, and have them do the same for you.
        For plans you both manage, such as a household or a project, create a new shared calendar that you both can
        edit. Either way, changes show up for both of you on every device without any extra app.
      </p>
      <p>
        Which route you choose depends on what you want the other person to do: see when you&apos;re busy, see the
        details, or add and move events themselves. Here&apos;s each option, step by step.
      </p>

      <h2>Ways to sync Google Calendar with another person</h2>
      <ul>
        <li>
          <strong>Share your calendar:</strong> they see your events, at the level of detail you choose. Good for a
          partner, an assistant or a coworker.
        </li>
        <li>
          <strong>Add their calendar:</strong> you see their events next to yours. They have to share it with you, or
          approve your request.
        </li>
        <li>
          <strong>Create a shared calendar:</strong> a separate calendar you both own and edit, for family plans, a
          trip or a team rota. Your personal calendars stay private.
        </li>
        <li>
          <strong>Invite them to events:</strong> for the occasional shared plan, simply add their email as a guest on
          the event. No calendar sharing needed.
        </li>
      </ul>
      <p>
        Couples often combine two of these: each shares their personal calendar as free/busy, so neither books over
        the other, and both edit one shared &ldquo;Home&rdquo; calendar for bills, visits and school events. Coworkers
        usually only need free/busy. An assistant needs editing rights on the calendar they manage. Start with the
        least access that does the job; you can raise it later in a few clicks.
      </p>

      <h2>How to share your Google Calendar with another person</h2>
      <p>Sharing works best from a computer, though the Android app can do it too.</p>
      <ol>
        <li>Open Google Calendar in a browser.</li>
        <li>
          In the left panel under <strong>My calendars</strong>, hover over the calendar you want to share and click
          the <strong>More</strong> icon (three dots).
        </li>
        <li>
          Choose <strong>Settings and sharing</strong>.
        </li>
        <li>
          Under <strong>Shared with</strong>, click <strong>Add people and groups</strong>.
        </li>
        <li>Type the other person&apos;s email address.</li>
        <li>Choose a permission level (see below).</li>
        <li>
          Click <strong>Send</strong>.
        </li>
      </ol>
      <p>
        They get an email and need to click the link in it to add your calendar. If they can&apos;t find it, ask them
        to check spam, or remove them from the list and add them again to resend.
      </p>

      <h3>Which permission to choose</h3>
      <ul>
        <li>
          <strong>See only free/busy (hide details):</strong> they see blocks of busy time with no titles.
        </li>
        <li>
          <strong>See event details:</strong> they see titles, times, places and descriptions.
        </li>
        <li>
          <strong>Make changes (see private events as free/busy):</strong> they can edit your events, but private ones
          only show as busy.
        </li>
        <li>
          <strong>Make changes and see event details:</strong> they can edit and see everything.
        </li>
        <li>
          <strong>Make changes and manage sharing:</strong> full control, including sharing with others. Save this for
          people you trust completely.
        </li>
      </ul>
      <p>
        For a partner, &ldquo;See event details&rdquo; is a common middle ground. For an assistant who books meetings
        for you, one of the &ldquo;Make changes&rdquo; levels is what you need.
      </p>

      <h2>How to add the other person&apos;s calendar</h2>
      <p>
        If they&apos;ve already shared their calendar with you, clicking the link in their email adds it. To request
        access yourself:
      </p>
      <ol>
        <li>Open Google Calendar on a computer.</li>
        <li>
          Next to <strong>Other calendars</strong>, click the add icon.
        </li>
        <li>
          Choose <strong>Subscribe to calendar</strong>.
        </li>
        <li>
          Type their email address. If they haven&apos;t shared it with you yet, Google sends them a request to grant
          access.
        </li>
      </ol>
      <p>
        Their calendar appears under <em>Other calendars</em>. Google notes you can&apos;t subscribe to a calendar from
        the Android or iPhone app, but once added on a computer it shows on your phone too.
      </p>

      <h2>Create a shared calendar you both edit</h2>
      <p>
        For household plans, a new calendar beats sharing your personal one. Everyone sees the same events, and your
        dentist appointments stay out of it.
      </p>
      <ol>
        <li>
          On a computer, next to <strong>Other calendars</strong>, click the add icon and choose{" "}
          <strong>Create new calendar</strong>.
        </li>
        <li>Name it, for example &ldquo;Family&rdquo; or &ldquo;Wedding planning&rdquo;, and create it.</li>
        <li>
          Open its <strong>Settings and sharing</strong> and add the other person under <strong>Shared with</strong>{" "}
          with <strong>Make changes and see event details</strong>.
        </li>
        <li>Pick a color so shared events stand out from your own.</li>
      </ol>
      <p>
        If one of you uses an iPhone calendar instead, see{" "}
        <Link href="/blog/share-iphone-calendar-with-family">how to share an iPhone calendar with family</Link>.
      </p>

      <h2>Troubleshooting a shared Google Calendar</h2>
      <ul>
        <li>
          <strong>Sharing is greyed out.</strong> On work or school accounts, the administrator decides whether you can
          share outside the organization.
        </li>
        <li>
          <strong>The calendar shows on the computer but not on the phone.</strong> In the Google Calendar app, open
          Settings, tap the shared calendar and make sure <strong>Sync</strong> is on, then tap Menu at the top left and choose{" "}
          <strong>Refresh</strong>.
        </li>
        <li>
          <strong>The other person uses Outlook or Apple Calendar.</strong> Sharing works best between Google accounts.
          Otherwise, give them your calendar&apos;s secret iCal address from Settings and sharing so they can subscribe
          to it in their app.
        </li>
      </ul>
      <p>
        Sharing lets you see each other&apos;s plans. To find a time that suits you both, TimeIQ can help: ask it for &ldquo;dinner with Alex next week&rdquo; and it checks your calendars, finds a time and
        sends the invite. It also reads calendars that aren&apos;t Google, through any iCal link.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Does the other person need a Google account?</h3>
      <p>
        For sharing through Google Calendar itself, yes. Without one, they can subscribe to your secret iCal address
        in another calendar app, read-only.
      </p>
      <h3>Can I stop sharing later?</h3>
      <p>
        Yes. Go back to Settings and sharing, find them under Shared with, and remove them. Their access ends.
      </p>
      <h3>Will they see my private events?</h3>
      <p>
        Events marked private only show as busy unless you give them &ldquo;Make changes and see event details&rdquo;
        or higher.
      </p>
      <p>
        Need to sync with someone on Outlook instead? Read{" "}
        <Link href="/blog/sync-outlook-and-google-calendar">how to sync Outlook and Google Calendar</Link>.
      </p>
    </>
  ),
};
