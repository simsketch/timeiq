import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "share-iphone-calendar-with-family",
  title: "How to share your iPhone calendar with family, step by step",
  description:
    "How to share your iPhone calendar with family: create a shared iCloud calendar, invite everyone, set who can edit, and keep work and school plans in view.",
  date: "2026-12-19",
  minutes: 4,
  keyword: "how to share iphone calendar with family",
  image: "/blog/share-iphone-calendar-with-family.webp",
  imageAlt:
    "An illustrated family kitchen wall where a large phone shows one shared calendar with color-coded events for each family member.",
  body: (
    <>
      <p>
        If you want to know how to share your iPhone calendar with family, the short answer is this: make a separate
        iCloud calendar called something like &ldquo;Family&rdquo;, then invite each person from the Calendar app
        with <em>Add Person</em>. Everyone you invite sees the same events on their iPhone, iPad or Mac, and you decide
        who can add and change things.
      </p>
      <p>
        It takes about five minutes. Below are the exact steps, how to set view-only or edit access, what to do for
        family members who use Android or Google Calendar, and a few habits that keep a shared family calendar useful
        instead of cluttered.
      </p>

      <h2>Before you start: what you need</h2>
      <ul>
        <li>
          <strong>iCloud turned on for Calendar.</strong> Shared calendars live in iCloud, so the calendar you share has
          to be an iCloud calendar, not a Google or Exchange one added to your iPhone.
        </li>
        <li>
          <strong>An email address for each person.</strong> Apple sends the invitation by email, so each family member
          needs an email address in your contacts (ideally the one tied to their Apple Account).
        </li>
        <li>
          <strong>A dedicated calendar.</strong> Sharing your personal calendar shares everything in it. A separate
          family calendar keeps your work meetings and private appointments to yourself.
        </li>
      </ul>
      <p>
        If your family already uses Family Sharing, you may see a calendar named &ldquo;Family&rdquo; in your list
        already, since Apple has long created one for Family Sharing groups. If it&apos;s there and everyone can see it,
        you can use it. If not, the steps below give you the same result and more control.
      </p>

      <h2>How to share your iPhone calendar with family</h2>
      <p>First, create the family calendar:</p>
      <ol>
        <li>Open the Calendar app and tap <strong>Calendars</strong> at the bottom of the screen.</li>
        <li>
          Tap <strong>Add Calendar</strong>. If you have several accounts, tap <strong>Accounts</strong> and choose{" "}
          <strong>iCloud</strong> first so the new calendar is stored in iCloud.
        </li>
        <li>Name it (for example &ldquo;Family&rdquo; or &ldquo;Home&rdquo;), pick a color, and tap <strong>Done</strong>.</li>
      </ol>
      <p>Then invite your family:</p>
      <ol>
        <li>In Calendar, tap <strong>Calendars</strong>.</li>
        <li>Tap the <strong>Info</strong> button (the small &ldquo;i&rdquo;) next to your new family calendar.</li>
        <li>
          Tap <strong>Add Person</strong>, then type a name or email address, or tap the add button to pick from your
          contacts.
        </li>
        <li>Tap <strong>Done</strong>. Repeat for each family member.</li>
      </ol>
      <p>
        Each person gets an invitation and has to accept it. Once they do, the calendar shows up in their Calendar app
        alongside their own calendars, and new events sync to everyone through iCloud.
      </p>

      <h2>Choose who can edit and who can only view</h2>
      <p>
        Edit access is great for a partner, less great for a seven-year-old with a new iPad. Check each person&apos;s
        access after they join:
      </p>
      <ol>
        <li>Open Calendar, tap <strong>Calendars</strong>, then tap the <strong>Info</strong> button next to the shared calendar.</li>
        <li>Tap the person&apos;s name.</li>
        <li>
          Turn <strong>Allow Editing</strong> on to let them add and change events, or off for view-only access.
        </li>
        <li>To stop sharing with someone, tap their name and then <strong>Delete</strong>.</li>
      </ol>
      <p>
        If the constant &ldquo;event added&rdquo; alerts get noisy, go to Settings, then Notifications, then Calendar,
        tap <strong>Customize Notifications</strong>, and turn off <strong>Shared Calendar Changes</strong>.
      </p>

      <h2>Family members on Android or Google Calendar</h2>
      <p>
        Apple&apos;s invite-and-accept flow works best when everyone is on Apple devices. For a family member who uses
        Android, you can publish a read-only link instead:
      </p>
      <ol>
        <li>Open Calendar, tap <strong>Calendars</strong>, then the <strong>Info</strong> button next to the family calendar.</li>
        <li>Turn on <strong>Public Calendar</strong>, then tap <strong>Share Link</strong>.</li>
        <li>Send the link by Messages or email. They can subscribe to it from Google Calendar on a computer.</li>
      </ol>
      <p>
        Two things to know: anyone who has a public link can see the calendar, so treat it like a password, and a
        subscribed calendar is view-only and refreshes on the other app&apos;s schedule, so changes can take a while to
        appear. Our guide to{" "}
        <Link href="/blog/what-is-an-ics-calendar-link">ICS calendar links</Link> explains how these subscriptions work.
        If your family lives mostly in Google, it may be simpler to{" "}
        <Link href="/blog/share-google-calendar-on-iphone">share a Google Calendar on iPhone</Link> instead.
      </p>

      <h2>Habits that keep a family calendar useful</h2>
      <ul>
        <li>
          <strong>Put the name in the title.</strong> &ldquo;Maya: dentist&rdquo; or &ldquo;Sam: soccer&rdquo; tells
          everyone who&apos;s involved at a glance, and it reads well in the small month view.
        </li>
        <li>
          <strong>Add the address in the Location field.</strong> Whoever drives can open directions straight from
          the event.
        </li>
        <li>
          <strong>Use repeating events for the routine stuff.</strong> Practices, lessons and bin day go in once with a
          repeat, so nobody has to remember to add them.
        </li>
        <li>
          <strong>Subscribe to school and club calendars.</strong> Many schools and leagues publish a calendar link.
          Subscribe to it once and term dates and game days appear on their own.
        </li>
        <li>
          <strong>Keep personal and work events on their own calendars.</strong> The family calendar is for things the
          family needs to know about. You can still see everything together in the Calendar app because it shows all
          your calendars at once.
        </li>
      </ul>

      <h2>When family plans collide with work</h2>
      <p>
        A shared family calendar solves the &ldquo;I didn&apos;t know about the recital&rdquo; problem at home. It
        doesn&apos;t stop a client from booking you at 3:30 on the afternoon of the recital, because most booking links
        only check your work calendar.
      </p>
      <p>
        That&apos;s the gap <Link href="/#start">TimeIQ</Link> fills. Connect your work calendar and add your iCloud
        family calendar&apos;s link, and your booking link only offers times that are free on both. When a family event
        lands on the shared calendar, that slot quietly disappears from your booking page. The first 7 meetings are
        free and you don&apos;t need a card.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I share my iPhone calendar without Family Sharing?</h3>
      <p>
        Yes. Sharing an iCloud calendar with <em>Add Person</em> works with anyone who has an email address. Family
        Sharing is optional.
      </p>
      <h3>Why can&apos;t my family member see the shared calendar?</h3>
      <p>
        Usually the invitation hasn&apos;t been accepted, or it went to an email that isn&apos;t linked to their Apple
        Account. Remove them, add them again with the right address, and ask them to check that Calendars is turned on
        in their iCloud settings.
      </p>
      <h3>Can I share my iPhone calendar with someone who has an Android phone?</h3>
      <p>
        Yes, as a read-only link. Turn on <strong>Public Calendar</strong> in the calendar&apos;s info screen and send
        them the link to subscribe to in Google Calendar. They&apos;ll see events but can&apos;t add or change them.
      </p>
      <p>
        If you&apos;re also juggling several calendars of your own, read{" "}
        <Link href="/blog/how-to-sync-calendars-on-iphone">how to sync calendars on iPhone</Link> next.
      </p>
    </>
  ),
};
