import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "iphone-calendar-not-syncing",
  title: "iPhone calendar not syncing with iPad? 9 fixes that work",
  description:
    "iPhone calendar not syncing with iPad? Work through these checks, from iCloud settings to sync range, using Apple's own steps, and get your events back in step.",
  date: "2026-12-21",
  minutes: 4,
  keyword: "iphone calendar not syncing with ipad",
  image: "/blog/iphone-calendar-not-syncing.webp",
  imageAlt:
    "An illustrated iPhone and iPad side by side showing different calendar events, with a small sync arrow reconnecting them.",
  body: (
    <>
      <p>
        When your iPhone calendar is not syncing with your iPad, the cause is almost always one of three things: the
        two devices are signed in to different Apple Accounts, iCloud Calendar is turned off on one of them, or the
        event lives on a calendar that isn&apos;t in iCloud at all. Check those first and most people are fixed in two
        minutes.
      </p>
      <p>
        If that doesn&apos;t do it, work down the list below. The steps follow{" "}
        <a href="https://support.apple.com/en-us/102543" target="_blank" rel="noopener noreferrer">
          Apple&apos;s own troubleshooting guide
        </a>{" "}
        for iCloud Calendars, with the current menu names for iOS and iPadOS 18 and later.
      </p>

      <h2>Quick checks before anything else</h2>
      <ol>
        <li>
          <strong>Check Apple&apos;s system status.</strong> Visit Apple&apos;s System Status page and make sure iCloud
          Calendars shows green. If Apple is having an outage, the fix is to wait.
        </li>
        <li>
          <strong>Update both devices.</strong> Go to Settings, then General, then Software Update on each one. Sync
          bugs are often fixed in point releases.
        </li>
        <li>
          <strong>Check the date and time.</strong> In Settings, then General, then Date &amp; Time, make sure the time
          and time zone are correct on both devices. A wrong clock can make sync fail or place events at odd times.
        </li>
        <li>
          <strong>Restart both devices.</strong> Simple, but it clears stuck background sync more often than you&apos;d
          expect.
        </li>
      </ol>

      <h2>Fixing an iPhone calendar not syncing with iPad: iCloud settings</h2>
      <p>Both devices need the same Apple Account and iCloud Calendar turned on.</p>
      <ol>
        <li>On the iPhone, open Settings and tap your name at the top. Note the email address shown.</li>
        <li>Do the same on the iPad. If the addresses differ, the devices will never share iCloud calendars.</li>
        <li>
          On each device, tap <strong>iCloud</strong>. Under the apps that use iCloud, tap <strong>See All</strong>{" "}
          (some versions say Show All).
        </li>
        <li>
          Tap <strong>iCloud Calendar</strong> and make sure the &ldquo;Use on this iPhone&rdquo; or &ldquo;Use on this
          iPad&rdquo; switch is on. On older versions, it&apos;s a simple Calendars switch.
        </li>
      </ol>
      <p>
        If you just turned it on, give it a few minutes on Wi-Fi before checking again.
      </p>

      <h2>Make sure the event is on an iCloud calendar</h2>
      <p>
        This catches a lot of people. Your iPhone can hold calendars from iCloud, Google, Outlook, and calendars stored
        only on the device. Only iCloud calendars sync to your iPad through iCloud.
      </p>
      <ol>
        <li>Open the event that&apos;s missing on the iPad and look at the <strong>Calendar</strong> field.</li>
        <li>
          If it names a calendar under a Google or Outlook account, that account needs to be added on the iPad too.
          Add the same account in the iPad&apos;s Settings, under Calendar accounts, and turn Calendars on for it.
        </li>
        <li>
          If it&apos;s on a calendar that isn&apos;t listed under iCloud, move the event: tap <strong>Edit</strong>, tap{" "}
          <strong>Calendar</strong>, and choose an iCloud calendar.
        </li>
      </ol>
      <p>
        Shared calendars are a special case. If someone shared an iCloud calendar with you, the invitation was sent to
        an email address and accepted on one device. Once accepted, it belongs to your Apple Account and should appear
        on the iPad too. If it only shows on one device, check that the invitation went to the address tied to the
        Apple Account both devices use.
      </p>
      <p>
        To stop this happening again, set iCloud as your default. Go to Settings, then Apps, then Calendar, tap{" "}
        <strong>Default Calendar</strong>, and pick an iCloud calendar. (On iOS 17 or earlier, it&apos;s Settings, then
        Calendar.) New events will go to iCloud automatically. Changing the default doesn&apos;t move events you
        already created.
      </p>

      <h2>Refresh and check what Calendar is showing</h2>
      <ol>
        <li>Open Calendar on the iPad and tap <strong>Calendars</strong>.</li>
        <li>Make sure every iCloud calendar has a checkmark. A hidden calendar looks exactly like a sync problem.</li>
        <li>Swipe down on the list of calendars to refresh.</li>
        <li>
          Close the Calendar app, go to the Home Screen, wait about a minute, and open it again.
        </li>
      </ol>

      <h2>Reset the sync range</h2>
      <p>
        Calendar only keeps events from a set window. If older events are missing, or nothing updates at all,
        changing this setting forces a fresh sync:
      </p>
      <ol>
        <li>Go to Settings, then Apps, then Calendar (Settings, then Calendar on iOS 17 or earlier).</li>
        <li>Tap <strong>Sync</strong>.</li>
        <li>
          If <strong>All Events</strong> is selected, pick a time range such as &ldquo;Events 1 Month Back&rdquo;. If
          a range is selected, pick All Events.
        </li>
        <li>Go back to the Home Screen and wait a few minutes.</li>
        <li>Open Calendar, tap <strong>Calendars</strong>, and swipe down to refresh.</li>
      </ol>
      <p>
        Do this on the device that&apos;s behind. If it fixes things, you can switch the setting back afterwards.
      </p>

      <h2>When you use more than Apple&apos;s calendars</h2>
      <p>
        If your iPhone and iPad are in sync but your work Outlook calendar, a school calendar or a partner&apos;s Google
        Calendar still don&apos;t line up, the issue is wider than iCloud. Our guide on{" "}
        <Link href="/blog/how-to-sync-calendars-on-iphone">how to sync calendars on iPhone</Link> covers adding Google
        and Outlook accounts, and{" "}
        <Link href="/blog/sync-outlook-and-google-calendar">syncing Outlook and Google Calendar</Link> covers the
        cross-platform side.
      </p>
      <p>
        If the real worry is people booking you when one of those calendars says you&apos;re busy,{" "}
        <Link href="/#start">TimeIQ</Link> gives you a booking link that checks all of them, including iCloud through
        its private calendar link, and only offers times that are free everywhere.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Why do events show on my iPhone but not my iPad?</h3>
      <p>
        Usually the event is on a calendar that isn&apos;t in iCloud (a Google, Outlook or on-device calendar), or the
        iPad is signed in to a different Apple Account. Check the event&apos;s Calendar field, then compare the account
        under your name in Settings on both devices.
      </p>
      <h3>How long does iCloud Calendar take to sync?</h3>
      <p>
        Apple doesn&apos;t publish a fixed interval, and changes normally appear within a few minutes when both devices
        are online. The Birthdays calendar is slower: Apple says it updates daily.
      </p>
      <h3>Will turning iCloud Calendar off and on delete my events?</h3>
      <p>
        Your events stay in iCloud. When you turn it back on, the device downloads them again. Events stored only on
        that device are a different story, so move them to an iCloud calendar first.
      </p>
    </>
  ),
};
