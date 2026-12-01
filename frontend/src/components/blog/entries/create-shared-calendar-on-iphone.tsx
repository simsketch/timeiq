import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "create-shared-calendar-on-iphone",
  title: "How to create a shared calendar on iPhone, step by step",
  description:
    "How to create a shared calendar on iPhone with iCloud: make the calendar, invite people, set who can edit, and share a read-only link with anyone.",
  date: "2026-12-13",
  minutes: 4,
  keyword: "how to create a shared calendar on iphone",
  image: "/blog/create-shared-calendar-on-iphone.webp",
  imageAlt:
    "Illustration of two iPhones showing the same colorful calendar, with small avatars of family members joined by a dotted line.",
  body: (
    <>
      <p>
        If you want to know how to create a shared calendar on iPhone, the short answer is: make a new iCloud calendar
        in the Calendar app, then tap its Info button and add people by email. Everyone you invite gets an invitation,
        and once they accept, events anyone adds show up on every phone, iPad and Mac signed in to those accounts.
      </p>
      <p>
        It takes about two minutes. Below are the exact steps, how to control who can edit, how to share a read-only
        version with people who don&apos;t use Apple devices, and a few habits that keep a shared calendar useful
        instead of cluttered.
      </p>

      <h2>Before you start: turn on iCloud Calendar</h2>
      <p>
        Sharing with invitations only works for calendars stored in iCloud. A calendar that lives only on your phone, or
        one that belongs to a Google or Exchange account, follows that service&apos;s sharing rules instead.
      </p>
      <ol>
        <li>Open <strong>Settings</strong> and tap your name at the top.</li>
        <li>Tap <strong>iCloud</strong> and make sure Calendar syncing is turned on.</li>
      </ol>
      <p>
        The people you invite need an Apple Account with iCloud too if they want to add and edit events. If someone
        doesn&apos;t have one, skip ahead to the public link option.
      </p>

      <h2>How to create a shared calendar on iPhone</h2>
      <p>First, make a calendar just for the group, so your personal events stay separate.</p>
      <ol>
        <li>Open the <strong>Calendar</strong> app and tap <strong>Calendars</strong> at the bottom of the screen.</li>
        <li>
          Tap <strong>Add Calendar</strong>. If iCloud isn&apos;t your default calendar account, tap{" "}
          <strong>Accounts</strong>, then <strong>iCloud</strong> first.
        </li>
        <li>Give it a clear name, like &ldquo;Family&rdquo;, &ldquo;Soccer carpool&rdquo; or &ldquo;Team on-call&rdquo;, pick a color, and tap <strong>Done</strong>.</li>
      </ol>
      <p>Now invite people to it:</p>
      <ol>
        <li>In <strong>Calendars</strong>, tap the <strong>Info</strong> button (the small &ldquo;i&rdquo;) next to your new calendar.</li>
        <li>Tap <strong>Add Person</strong>.</li>
        <li>Type a name or email address, or tap the add button to pick from your contacts.</li>
        <li>Tap <strong>Done</strong>.</li>
      </ol>
      <p>
        Each person receives an invitation to join. Until they accept, they won&apos;t see the calendar. The contact
        needs an email address, so if someone is in your contacts with only a phone number, add their Apple Account
        email first.
      </p>

      <h2>Choose who can edit</h2>
      <p>
        Letting everyone add and change events is ideal for a household, less so for a schedule you publish to a club
        or class. You can set editing per person:
      </p>
      <ol>
        <li>Open <strong>Calendars</strong> and tap the <strong>Info</strong> button next to the shared calendar.</li>
        <li>Tap the person&apos;s name.</li>
        <li>Turn <strong>Allow Editing</strong> on or off.</li>
      </ol>
      <p>
        On the same screen, tap <strong>Delete</strong> to stop sharing the calendar with that person.
      </p>

      <h2>Share a read-only link with anyone</h2>
      <p>
        Grandparents on Android, a coach who uses Outlook, a babysitter who just wants to look: a public calendar link
        lets anyone subscribe without an Apple Account. They can see events but can&apos;t change them.
      </p>
      <ol>
        <li>Open <strong>Calendars</strong> and tap the <strong>Info</strong> button next to the iCloud calendar.</li>
        <li>Turn on <strong>Public Calendar</strong>.</li>
        <li>Tap <strong>Share Link</strong> and send it by Messages, Mail or any other app.</li>
      </ol>
      <p>
        The link starts with <code>webcal://</code>. Most calendar apps, including Google Calendar and Outlook, can
        subscribe to it. Our guide on{" "}
        <Link href="/blog/add-ics-calendar-to-google-calendar">adding an ICS calendar to Google Calendar</Link> walks
        through the Google side. Treat the link like a password, because anyone who has it can read the calendar.
      </p>

      <h2>Tips that keep a shared calendar useful</h2>
      <ul>
        <li>
          <strong>One calendar per group.</strong> A &ldquo;Family&rdquo; calendar and a separate &ldquo;Kids&apos;
          sports&rdquo; calendar are easier to read than one calendar with everything.
        </li>
        <li>
          <strong>Put details in the event.</strong> Add the address and who&apos;s driving to the event notes, so nobody
          has to ask in the group chat.
        </li>
        <li>
          <strong>Quiet the notifications.</strong> If every change pings you, go to <strong>Settings</strong>,{" "}
          <strong>Notifications</strong>, <strong>Calendar</strong>, then <strong>Customize Notifications</strong>, and
          turn off <strong>Shared Calendar Changes</strong>.
        </li>
        <li>
          <strong>Mixed households can use Google.</strong> If half the family uses Android, a shared Google calendar
          may be simpler. See{" "}
          <Link href="/blog/share-google-calendar-on-iphone">how to share a Google Calendar on iPhone</Link>.
        </li>
      </ul>

      <h2>Make sure shared events count when people book you</h2>
      <p>
        A shared family calendar solves one problem and quietly creates another: your work booking link usually
        can&apos;t see it. A client grabs Thursday at 4 while that slot is already on the family calendar as a school
        pickup.
      </p>
      <p>
        TimeIQ fixes this by checking every calendar you connect before it offers a time, including iCloud and shared
        calendars through their iCal link, alongside Google and Outlook. You get one booking link that respects the
        school run, and an assistant you can ask in plain words, like &ldquo;find an hour for the dentist next
        week.&rdquo; The first 7 meetings are free, no card needed.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I share an iPhone calendar with someone who has an Android phone?</h3>
      <p>
        Yes, as read-only. Turn on <strong>Public Calendar</strong> and send them the link. They can subscribe in
        Google Calendar, but they can&apos;t add or edit events. For full editing on both sides, use a shared Google
        calendar instead.
      </p>
      <h3>Why doesn&apos;t the person I invited see the shared calendar?</h3>
      <p>
        They need to accept the invitation, and they need iCloud Calendar turned on with the same Apple Account the
        invite was sent to. Check that you used the right email address.
      </p>
      <h3>How do I delete a shared calendar?</h3>
      <p>
        Tap <strong>Calendars</strong>, tap the <strong>Info</strong> button next to it, and tap{" "}
        <strong>Delete Calendar</strong> at the bottom. If you only want to remove one person, tap their name and tap{" "}
        <strong>Delete</strong> instead.
      </p>
      <p>
        Setting this up for the whole household? Read{" "}
        <Link href="/blog/share-iphone-calendar-with-family">how to share your iPhone calendar with family</Link> next.
      </p>
    </>
  ),
};
