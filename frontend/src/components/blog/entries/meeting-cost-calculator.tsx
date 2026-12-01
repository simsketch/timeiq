import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "meeting-cost-calculator",
  title: "Meeting cost calculator: what your meetings really cost",
  description:
    "Use a free meeting cost calculator to see what a recurring meeting costs per session and per year, learn the formula, and find five ways to cut the bill.",
  date: "2026-12-12",
  minutes: 4,
  keyword: "meeting cost calculator",
  image: "/blog/meeting-cost-calculator.webp",
  imageAlt:
    "An illustrated meeting table with six chairs, a wall clock and a running price tag climbing above the table.",
  body: (
    <>
      <p>
        A meeting cost calculator turns a meeting into a number: how much salary time the people in the room spend on
        it, per session and per year. Our free <Link href="/tools/meeting-cost">meeting cost calculator</Link> takes
        five inputs (attendees, average salary, length, how often it runs and overhead) and shows the cost per meeting,
        the cost per year and the hours it uses up.
      </p>
      <p>
        The number is usually bigger than people expect. A weekly one-hour meeting with six people on an average
        salary of $85,000 costs about $16,000 a year. Below is the formula, a worked example, and what to do once you
        see your own figure.
      </p>

      <h2>How a meeting cost calculator works</h2>
      <p>The math is simple. The calculator works it out in four steps:</p>
      <ol>
        <li>
          <strong>Loaded hourly cost.</strong> Average salary, plus benefits and overhead, divided by 2,080 working
          hours in a year (40 hours a week for 52 weeks).
        </li>
        <li>
          <strong>Cost per meeting.</strong> Loaded hourly cost times the number of people times the length in hours.
        </li>
        <li>
          <strong>Cost per year.</strong> Cost per meeting times how many times it runs a week times 50 working weeks.
        </li>
        <li>
          <strong>People-hours.</strong> The same sum without the money: people times hours times meetings a year.
        </li>
      </ol>
      <p>
        Overhead matters. Employers pay more than salary for each person: payroll taxes, health cover, retirement
        contributions, equipment and office space. For US employers, adding 25 to 40% on top of salary is typical.
      </p>

      <h2>A worked example</h2>
      <p>Take a standard weekly team meeting:</p>
      <ul>
        <li>6 people</li>
        <li>$85,000 average salary</li>
        <li>30% benefits and overhead</li>
        <li>60 minutes, once a week</li>
      </ul>
      <p>Here&apos;s how it adds up:</p>
      <ol>
        <li>$85,000 plus 30% is $110,500 a year per person, or about $53 an hour.</li>
        <li>Six people for one hour: about <strong>$319 per meeting</strong>.</li>
        <li>Fifty meetings a year: about <strong>$15,900 a year</strong>.</li>
        <li>That&apos;s <strong>300 people-hours</strong>, close to two months of one person&apos;s working time.</li>
      </ol>
      <p>
        Cut the same meeting to 30 minutes and you save roughly $8,000 a year. The calculator shows that saving
        automatically for any meeting longer than half an hour.
      </p>

      <p>
        The same method works for any shape of meeting. A daily 15-minute stand-up with eight people runs five times a
        week, so it often costs more over a year than the weekly hour above. A monthly all-hands with 40 people can top
        both. Try a few of your own recurring meetings side by side and the biggest line item is usually a surprise.
      </p>

      <h2>Get your numbers (and a full report) free</h2>
      <p>
        Open the <Link href="/tools/meeting-cost">meeting cost calculator</Link> and put in your own meeting. The
        results update as you type, with no sign-up needed.
      </p>
      <p>
        Below the results, enter your email under <strong>Get the full report by email</strong> and we&apos;ll send
        your numbers plus five practical ways to cut the bill. It&apos;s free. It&apos;s handy to forward to a manager
        or bring to the next planning session, where &ldquo;this meeting costs us $16,000 a year&rdquo; tends to start
        a useful conversation.
      </p>

      <h2>Five ways to cut what meetings cost</h2>
      <ol>
        <li>
          <strong>Shorten the default.</strong> Calendars default to 30 and 60 minutes. Try 25 and 50, or 15 for status
          checks. Most meetings fill the time they&apos;re given.
        </li>
        <li>
          <strong>Trim the invite list.</strong> Each extra attendee adds their full hourly cost. Make people optional
          when they only need the outcome, and share notes afterward.
        </li>
        <li>
          <strong>Run it less often.</strong> Weekly to every other week halves the cost. Put 0.5 in the
          &ldquo;times per week&rdquo; field to see the difference.
        </li>
        <li>
          <strong>Move updates to writing.</strong> If a meeting is mostly people reading out progress, a shared doc
          or a short message thread does the job, and the meeting can focus on decisions.
        </li>
        <li>
          <strong>Review recurring meetings each quarter.</strong> Series outlive their purpose. Put an end date on
          every new series and ask &ldquo;would we create this today?&rdquo; when it ends.
        </li>
      </ol>

      <h2>What the number leaves out</h2>
      <p>A meeting cost calculator measures salary time, so treat it as a floor:</p>
      <ul>
        <li>
          <strong>Switching cost.</strong> A 30-minute meeting in the middle of a morning can break a block of focused
          work into two short pieces.
        </li>
        <li>
          <strong>Scheduling time.</strong> The emails it took to find a slot, and the reshuffles when someone was
          double booked.
        </li>
        <li>
          <strong>Value.</strong> Some meetings are worth far more than they cost: a decision made, a deal closed, a
          problem caught early. The goal is to keep those and shrink the rest.
        </li>
      </ul>

      <h2>Spend less time arranging the meetings you keep</h2>
      <p>
        <Link href="/">TimeIQ</Link> handles the arranging side. One booking link checks all your calendars before
        offering a time, with buffers between meetings and a daily limit so your calendar keeps room for real work.
        You can also type &ldquo;30 minutes with Sam Thursday&rdquo; into Ask TimeIQ and it books it, or CC
        agent@timeiq.app on an email thread to find a time for everyone. If you charge for your time, the{" "}
        <Link href="/tools/freelance-rate">freelance rate calculator</Link> helps you price it.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>How do you calculate the cost of a meeting?</h3>
      <p>
        Multiply each attendee&apos;s loaded hourly cost (salary plus overhead, divided by 2,080) by the meeting length
        in hours, then add everyone up. For a yearly figure, multiply by how many times it runs.
      </p>
      <h3>What if attendees earn very different salaries?</h3>
      <p>
        Use the average salary of the group. It gives the same total as adding each person separately, as long as the
        average is accurate.
      </p>
      <h3>Is the meeting cost calculator free?</h3>
      <p>
        Yes. The calculator and the emailed report are both free, and you don&apos;t need an account.
      </p>
      <p>
        Run your own numbers in the <Link href="/tools/meeting-cost">free meeting cost calculator</Link> and get the
        full report in your inbox.
      </p>
    </>
  ),
};
