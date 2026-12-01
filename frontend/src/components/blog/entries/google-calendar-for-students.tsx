import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "google-calendar-for-students",
  title: "Google Calendar for students: a simple setup that lasts all term",
  description:
    "Set up Google Calendar for students in under 30 minutes: color-coded class calendars, tasks for assignments, Classroom due dates and reminders that work.",
  date: "2026-12-23",
  minutes: 4,
  keyword: "google calendar for students",
  image: "/blog/google-calendar-for-students.webp",
  imageAlt:
    "An illustrated student desk with a laptop showing a color-coded weekly calendar, a stack of textbooks and a coffee mug.",
  body: (
    <>
      <p>
        Google Calendar for students works best with a simple structure: one calendar per area of life (classes, work,
        social), every class entered once as a repeating event, assignments added as tasks with due dates, and
        reminders set so you hear about deadlines before they arrive. Set that up once at the start of term and the
        calendar does most of the remembering for you.
      </p>
      <p>
        This guide walks through each step on a computer, where Google Calendar&apos;s settings live, then covers
        Google Classroom, study planning and a few habits that keep the system going past week three.
      </p>

      <h2>Step 1: Create a calendar for each part of your life</h2>
      <p>
        Separate calendars let you color-code your week and hide what you don&apos;t need to see. A good starting set
        is <em>Classes</em>, <em>Study</em>, <em>Work</em> and <em>Personal</em>. Calendars can only be created in a web
        browser:
      </p>
      <ol>
        <li>Open Google Calendar on your computer.</li>
        <li>
          In the left sidebar, next to <strong>Other calendars</strong>, click the plus icon (Add other calendars),
          then <strong>Create new calendar</strong>.
        </li>
        <li>Enter a name and an optional description.</li>
        <li>Click <strong>Create calendar</strong>. Repeat for each one.</li>
      </ol>
      <p>To color them:</p>
      <ol>
        <li>In the left sidebar under <strong>My calendars</strong>, find the calendar.</li>
        <li>Next to it, click <strong>Options</strong> (the three dots).</li>
        <li>Pick a color, or choose <strong>Add custom color</strong>.</li>
      </ol>
      <p>
        If you&apos;re using a school Google account, check whether your school limits what you can create. If you plan
        to keep the calendar after you graduate, build it in a personal account and share it with your school one.
      </p>

      <h2>Step 2: Add your class schedule once</h2>
      <p>
        Enter each class as a repeating event on your <em>Classes</em> calendar: create the event, set the day and
        time, choose the repeat option (for example weekly on Monday and Wednesday), and set it to end on the last day
        of term. Put the room number in the location field and your professor&apos;s office hours in the description.
      </p>
      <p>
        Many schools also publish an academic calendar or timetable as a calendar link. If yours does, subscribe to it
        rather than copying dates by hand. Our guide on{" "}
        <Link href="/blog/add-ics-calendar-to-google-calendar">adding an ICS calendar to Google Calendar</Link> shows
        how.
      </p>

      <h2>Step 3: Track assignments as tasks</h2>
      <p>
        Tasks sit on your calendar on their due date, and you can tick them off. Google notes that only you can see your
        tasks in Google Calendar.
      </p>
      <ol>
        <li>In Google Calendar, click an empty slot on the due date, or click <strong>Create</strong> at the top left.</li>
        <li>Click <strong>Task</strong>.</li>
        <li>Add a title (&ldquo;BIO 101: lab report&rdquo;), date, time and details.</li>
        <li>Click <strong>Save</strong>.</li>
      </ol>
      <p>
        For weekly work like readings or problem sets, set the task&apos;s date and time and then choose{" "}
        <strong>Repeat</strong>. One catch: tasks with subtasks can&apos;t repeat.
      </p>
      <p>
        A habit that helps: add the task on the due date, then add a separate &ldquo;start lab report&rdquo; event a
        week earlier on your <em>Study</em> calendar. The deadline reminds you when it&apos;s due; the study block
        reminds you to begin.
      </p>

      <h2>Step 4: Use Google Classroom due dates</h2>
      <p>
        If your classes use Google Classroom, you may not need to type assignments at all. According to{" "}
        <a
          href="https://support.google.com/edu/classroom/answer/6272985"
          target="_blank"
          rel="noopener noreferrer"
        >
          Google&apos;s Classroom help
        </a>
        , each class gets its own Google Calendar shared with your teacher and classmates, and any classwork with a due
        date appears on it automatically. Work without a due date doesn&apos;t show up, so check Classroom itself
        for those.
      </p>
      <p>
        If you can&apos;t see your class calendars at all, Google says your school administrator has probably turned
        Calendar off for your account. Ask your school&apos;s IT help desk.
      </p>

      <h2>Step 5: Set reminders you&apos;ll actually notice</h2>
      <p>Default notifications apply to every new event on a calendar, so set them once per calendar:</p>
      <ol>
        <li>Open Google Calendar in a web browser.</li>
        <li>At the top right, click the <strong>Settings menu</strong> (gear), then <strong>Settings</strong>.</li>
        <li>
          On the left under <strong>Settings for my calendars</strong>, click the calendar, then{" "}
          <strong>Calendar settings</strong>.
        </li>
        <li>
          Under <strong>Event notifications</strong> and <strong>All-day event notifications</strong>, edit the alerts or
          click <strong>Add notification</strong>.
        </li>
      </ol>
      <p>
        For classes, 10 minutes before is plenty. For exams, add a second notification a few days ahead on the event
        itself so you have time to study. Install the Google Calendar app on your phone so the alerts reach you away
        from your laptop.
      </p>

      <h2>Habits that keep Google Calendar for students working</h2>
      <ul>
        <li>
          <strong>Do a Sunday review.</strong> Ten minutes looking at the week ahead catches clashes and deadlines
          early.
        </li>
        <li>
          <strong>Block study time like a class.</strong> If it&apos;s on the calendar, it&apos;s harder to give away.
          Two focused hours on Tuesday beat &ldquo;sometime this week&rdquo;.
        </li>
        <li>
          <strong>Hide what you don&apos;t need.</strong> Untick a calendar in the sidebar to hide it during exam week,
          without deleting anything.
        </li>
        <li>
          <strong>Make group projects easy to schedule.</strong> Share your availability rather than trading messages.
          Google Calendar lets personal accounts create one free booking page, which works well for tutoring or study
          groups.
        </li>
      </ul>
      <p>
        If you tutor, freelance or run a club and your week spans a school account, a personal Google account and a
        part-time job&apos;s Outlook calendar, <Link href="/#start">TimeIQ</Link> can give you one booking link that
        checks all of them, so nobody books you during a lecture.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Is Google Calendar free for students?</h3>
      <p>
        Yes. Google Calendar is free with any personal Google account, and if your school uses Google Workspace for
        Education, your school account may include it as well.
      </p>
      <h3>Can I see Google Classroom assignments in Google Calendar?</h3>
      <p>
        Yes. Classwork with a due date shows on each class&apos;s Google Calendar automatically. Items without a due
        date don&apos;t appear.
      </p>
      <h3>Should I use my school or personal Google account?</h3>
      <p>
        Use your school account for Classroom calendars, since they&apos;re created there. For everything else,
        a personal account is yours to keep after you graduate.
      </p>
      <p>
        For more ways to plan your days, read{" "}
        <Link href="/blog/use-google-calendar-as-a-planner">how to use Google Calendar as a planner</Link>.
      </p>
    </>
  ),
};
