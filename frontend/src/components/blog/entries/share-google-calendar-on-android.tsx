import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "share-google-calendar-on-android",
  title: "How to share a Google Calendar on Android",
  description:
    "Share a Google Calendar on Android in a few taps: pick the calendar, add people, choose permissions and send. Plus how to see shared calendars on your phone.",
  date: "2026-12-30",
  minutes: 4,
  keyword: "share google calendar android",
  image: "/blog/share-google-calendar-on-android.webp",
  imageAlt:
    "An illustrated Android phone showing a calendar settings screen, with small avatars of family members being added to a shared calendar.",
  body: (
    <>
      <p>
        You can share a Google Calendar on Android right from the app. Open Google Calendar, tap{" "}
        <strong>Menu</strong> at the top left, tap <strong>Settings</strong>, pick the calendar, then under{" "}
        <strong>Shared with</strong> tap <strong>Add people or groups</strong>. Choose a permission level and tap{" "}
        <strong>Save</strong>. The other person gets an email with a link to add your calendar.
      </p>
      <p>
        That&apos;s the whole job for most people. Below are the full steps, what each permission means, how to see a
        calendar someone shared with you, and fixes for the usual hiccups.
      </p>

      <h2>How to share a Google Calendar on Android</h2>
      <ol>
        <li>Open the Google Calendar app on your Android phone or tablet.</li>
        <li>
          Tap <strong>Menu</strong> (the three lines at the top left).
        </li>
        <li>
          Scroll down and tap <strong>Settings</strong>.
        </li>
        <li>Tap the calendar you want to share.</li>
        <li>
          Under <strong>Shared with</strong>, tap <strong>Add people or groups</strong>.
        </li>
        <li>Search for and choose a name, an email address or a group. You can add several at once.</li>
        <li>Pick a permission level.</li>
        <li>
          Tap <strong>Save</strong>.
        </li>
      </ol>
      <p>
        Each person receives an email and has to click the link in it before your calendar appears for them. Until they
        do, nothing changes on their side.
      </p>
      <p>
        Tip: rather than sharing your main calendar, consider creating a separate one for the shared plans, like
        &ldquo;Family&rdquo; or &ldquo;Team rota&rdquo;. That keeps your own appointments private. Creating a new
        calendar is done in Google Calendar on a computer, and it then shows in the app.
      </p>

      <h2>Which permission level to choose</h2>
      <p>The app offers the same five levels as the web:</p>
      <ul>
        <li>
          <strong>See only free/busy (hide details):</strong> they see when you&apos;re busy, without titles or
          places.
        </li>
        <li>
          <strong>See event details:</strong> they see event names, times, places and descriptions.
        </li>
        <li>
          <strong>Make changes (see private events as free/busy):</strong> they can edit events that aren&apos;t
          private.
        </li>
        <li>
          <strong>Make changes and see event details:</strong> they can edit events and see everything.
        </li>
        <li>
          <strong>Make changes and manage sharing:</strong> full control, including sharing your calendar with others.
        </li>
      </ul>
      <p>
        Free/busy suits a coworker who just needs to know when you&apos;re around. A partner or family member usually
        wants event details. Give editing rights only to people who will actually add or move events.
      </p>
      <p>
        You can mix levels on one calendar. A partner might get &ldquo;Make changes and see event details&rdquo;
        while a babysitter gets free/busy only. If you change your mind, return to the same screen and pick a new level
        for that person; there&apos;s no need to remove and re-invite them. Menu labels can look slightly different
        across phone makers and app versions, but the Settings, calendar name and Shared with path stays the same.
      </p>

      <h2>How to see a calendar someone shared with you</h2>
      <p>
        When someone shares a calendar with you, open their email and click the link to add it. The calendar then
        appears in the app&apos;s menu list. Google notes you can&apos;t subscribe to a new calendar from inside the
        Android app, so if you want to add a calendar by email address or URL, do it in Google Calendar on a computer,
        under <strong>Other calendars</strong>. It syncs to your phone afterwards.
      </p>
      <p>If the shared calendar still doesn&apos;t show on your phone:</p>
      <ol>
        <li>
          Tap <strong>Menu</strong> and make sure the box next to the calendar&apos;s name is ticked.
        </li>
        <li>
          Go to <strong>Settings</strong>, tap the calendar, and check that <strong>Sync</strong> is on.
        </li>
        <li>
          Tap <strong>Menu</strong>, then <strong>Refresh</strong>.
        </li>
        <li>
          In your phone&apos;s own Settings app, open your accounts (on many phones, <em>Passwords, passkeys &amp;
          accounts</em>), pick your Google Account, tap <strong>Account sync</strong> and make sure Calendar is on.
        </li>
      </ol>
      <p>New calendars can take a little while to appear after sync is turned on, so give it a few minutes.</p>

      <h2>Stop sharing or change permissions</h2>
      <ol>
        <li>
          Open <strong>Menu</strong>, then <strong>Settings</strong>, and tap the calendar.
        </li>
        <li>
          Under <strong>Shared with</strong>, find the person.
        </li>
        <li>
          Tap <strong>Remove</strong> next to their name to stop sharing, or change their permission.
        </li>
      </ol>
      <p>
        If you&apos;re on a work or school account and can&apos;t share at all, your administrator has probably turned
        sharing off, and only they can change it. Making a calendar fully public, for a club or a
        class, is done on a computer under the calendar&apos;s <em>Access permissions for events</em>.
      </p>

      <h2>Sharing with people who aren&apos;t on Google</h2>
      <p>
        Calendar sharing works best between Google accounts. If someone uses an iPhone calendar or Outlook, they can
        subscribe to your calendar&apos;s secret iCal address instead, which you&apos;ll find in the calendar&apos;s
        settings in Google Calendar on a computer. Keep that address private, since anyone with it can see your
        events. The <Link href="/blog/share-google-calendar-on-iphone">iPhone sharing guide</Link> covers the Apple side.
      </p>
      <p>
        Sharing shows others when you&apos;re busy. To let people book a time with you, TimeIQ gives you one booking
        link that checks every calendar you connect, including shared and family calendars, and it has an Android app
        for managing it on the go.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Can I share my Google Calendar from my Android phone without a computer?</h3>
      <p>
        Yes. Sharing an existing calendar works in the Android app. Creating a new calendar or subscribing to someone
        else&apos;s by URL still needs a browser.
      </p>
      <h3>Why can&apos;t the other person see my calendar?</h3>
      <p>
        Usually they haven&apos;t clicked the link in the invitation email yet. Ask them to check spam, or remove and
        re-add them to send it again.
      </p>
      <h3>Can I share just one event instead of a whole calendar?</h3>
      <p>
        Yes. Open the event, add them as a guest, and save. They get an invitation for that event only.
      </p>
      <p>
        For more ways to keep two people&apos;s plans in step, see{" "}
        <Link href="/blog/sync-google-calendar-with-another-person">how to sync Google Calendar with another person</Link>
        .
      </p>
    </>
  ),
};
