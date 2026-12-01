import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "how-to-sync-calendars-on-iphone",
  title: "How to sync calendars on iPhone: Google, Outlook and iCloud",
  description:
    "How to sync calendars on iPhone step by step: add Google and Outlook accounts, turn on iCloud, subscribe to .ics links and pick a default calendar.",
  date: "2026-12-01",
  minutes: 4,
  keyword: "how to sync calendars iphone",
  image: "/blog/how-to-sync-calendars-on-iphone.webp",
  imageAlt:
    "An illustrated iPhone showing one calendar view, with colored lines flowing in from Google, Outlook and iCloud calendar icons.",
  body: (
    <>
      <p>
        If you want to know how to sync calendars on iPhone, the short answer is that you add each calendar account
        once in Settings, and the built-in Calendar app shows them all together. Google, Outlook.com, Microsoft 365
        and iCloud calendars stay in sync in both directions, so an event you add on your phone shows up on your
        laptop too.
      </p>
      <p>
        Below are the steps for each kind of calendar, plus how to add read-only calendars like school schedules or
        sports fixtures, and a few settings that stop events from landing in the wrong place. The menu names match
        current iOS. On older versions, Calendar sits directly in the main Settings list instead of under Apps.
      </p>

      <h2>How to sync calendars on iPhone, starting with Google</h2>
      <p>
        Google&apos;s own help page walks through the same route Apple uses. Once you sign in, your Google events
        appear in the iPhone Calendar app and changes flow both ways.
      </p>
      <ol>
        <li>Open the <strong>Settings</strong> app.</li>
        <li>
          Scroll down, tap <strong>Apps</strong>, then tap <strong>Calendar</strong>.
        </li>
        <li>
          Tap <strong>Calendar Accounts</strong>, then <strong>Add Account</strong>, then <strong>Google</strong>.
        </li>
        <li>Sign in with your Google account and follow the prompts.</li>
        <li>
          Turn on <strong>Calendars</strong> (you can leave Mail and Contacts off if you only want the calendar),
          then tap <strong>Save</strong>.
        </li>
        <li>Open the Calendar app. Your Google events should appear within a minute or two.</li>
      </ol>
      <p>
        If you use a Google calendar that someone else shared with you and it doesn&apos;t show up, check that
        you&apos;ve accepted the share in Google Calendar on the web first. Shared calendars sometimes need to be
        added to your own account before your phone can see them.
      </p>

      <h2>Sync Outlook or Microsoft 365 calendars</h2>
      <p>Microsoft&apos;s instructions for connecting Outlook to the iPhone Calendar app follow the same pattern.</p>
      <ol>
        <li>
          Open <strong>Settings</strong>, scroll down to <strong>Apps</strong>, then tap <strong>Calendar</strong>.
        </li>
        <li>
          Tap <strong>Calendar Accounts</strong>, then select an existing account or tap <strong>Add Account</strong>.
        </li>
        <li>
          For a personal account, choose <strong>Outlook.com</strong>. For a work or school account, choose the
          account type your organization uses and follow the prompts.
        </li>
        <li>
          Back in the accounts list, select the account and turn on the <strong>Calendars</strong> toggle.
        </li>
        <li>
          Open the Calendar app and tap <strong>Calendars</strong> at the bottom of the screen to check the new
          calendars are ticked.
        </li>
      </ol>
      <p>
        Some workplaces block personal devices from syncing work mail and calendars, or require their own app. If
        sign-in keeps failing, your IT team can tell you whether the built-in Calendar app is allowed.
      </p>

      <h2>Turn on iCloud Calendar</h2>
      <p>
        iCloud calendars are the ones you create on your Apple devices. To make sure they sync across your iPhone,
        iPad and Mac, go to <strong>Settings</strong>, tap <strong>your name</strong>, then{" "}
        <strong>iCloud</strong>, and make sure Calendars is switched on. Every device needs to be signed in with the
        same Apple Account for this to work.
      </p>
      <p>
        To create a new iCloud calendar, open the Calendar app, tap <strong>Calendars</strong>, tap{" "}
        <strong>Add Calendar</strong>, give it a name and pick a color.
      </p>

      <h2>Subscribe to a read-only calendar (.ics link)</h2>
      <p>
        School terms, team fixtures, public holidays and many work tools publish calendars as an <code>.ics</code>{" "}
        link. You can subscribe to these on your iPhone. They update on their own, but you can&apos;t edit them.
      </p>
      <ol>
        <li>Open the Calendar app and tap <strong>Calendars</strong>.</li>
        <li>
          Tap <strong>Add Calendar</strong>, then <strong>Add Subscription Calendar</strong>.
        </li>
        <li>
          Paste the URL of the <code>.ics</code> calendar and tap <strong>Find</strong>.
        </li>
        <li>Choose a name and color, then save.</li>
      </ol>
      <p>
        You can also tap an <code>.ics</code> link in Safari, Mail or Messages, and your iPhone will offer to
        subscribe. Not sure what these links are? Our guide to{" "}
        <Link href="/blog/what-is-an-ics-calendar-link">ICS calendar links</Link> explains where to find them and how
        to keep them private.
      </p>

      <h2>Settings that keep everything in the right place</h2>
      <p>Once your calendars are syncing, a few settings save a lot of confusion later.</p>
      <ul>
        <li>
          <strong>Default calendar.</strong> In Settings, tap Apps, then Calendar, then{" "}
          <strong>Default Calendar</strong>, and pick where new events should go. If work events keep landing in
          your personal calendar, this is usually why.
        </li>
        <li>
          <strong>Fetch New Data.</strong> Under Calendar Accounts you&apos;ll find <strong>Fetch New Data</strong>.
          Accounts that support push update straight away. For the rest, you can set how often your iPhone checks.
          Apple notes that &ldquo;Automatically&rdquo; downloads new data when your iPhone is charging and on Wi-Fi.
        </li>
        <li>
          <strong>Show or hide calendars.</strong> In the Calendar app, tap Calendars and untick any you don&apos;t
          need to see. Hidden calendars still sync, they just stay out of your way.
        </li>
      </ul>

      <h2>When syncing isn&apos;t enough</h2>
      <p>
        Getting every calendar onto your phone is half the job. The other half is making sure the people who book
        time with you can see the same picture. Many booking pages only check one or two calendars, so a family
        event in iCloud or a school calendar from an <code>.ics</code> link can still get double-booked. Our post on{" "}
        <Link href="/blog/double-booked-how-to-stop">how to stop getting double booked</Link> covers that in more
        detail.
      </p>
      <p>
        This is the problem TimeIQ was built for. It reads Google, Outlook and any calendar with an{" "}
        <code>.ics</code> link, including iCloud, shared and family calendars, and gives you one booking link that
        only offers times when you&apos;re free across all of them. It also has an iPhone app, and the first 7
        meetings are free with no card.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Why are my Google calendars not showing on my iPhone?</h3>
      <p>
        Check that Calendars is switched on for your Google account under Settings, Apps, Calendar, Calendar
        Accounts. Then open the Calendar app, tap Calendars and make sure the Google calendars are ticked.
      </p>
      <h3>Can I sync calendars on iPhone without iCloud?</h3>
      <p>
        Yes. Google and Outlook accounts sync directly with their own servers, so you can use them without turning
        on iCloud Calendar at all.
      </p>
      <h3>Can I edit a subscribed calendar on my iPhone?</h3>
      <p>
        No. Subscribed <code>.ics</code> calendars are read-only. To change an event, edit it in the app that
        publishes the calendar.
      </p>
      <p>
        Ready to let people book you without clashing with any of those calendars?{" "}
        <Link href="/#start">Try TimeIQ free</Link>.
      </p>
    </>
  ),
};
