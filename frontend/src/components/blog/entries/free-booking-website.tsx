import Link from "next/link";
import type { Post } from "../posts";

export const post: Post = {
  slug: "free-booking-website",
  title: "How to create a booking website for free (step by step)",
  description:
    "How to create a booking website for free: pick a free booking tool, set your hours, publish a simple site and add a Book now button, all in an afternoon.",
  date: "2026-12-29",
  minutes: 4,
  keyword: "how to create a booking website for free",
  image: "/blog/free-booking-website.webp",
  imageAlt:
    "An illustrated laptop showing a simple one-page website with a large Book now button and a calendar of open time slots.",
  body: (
    <>
      <p>
        Here&apos;s how to create a booking website for free: sign up for a scheduling tool with a free plan, set the
        hours and services people can book, then either share its booking page as your website or add a{" "}
        <strong>Book now</strong> button to a free site builder page. You can do the whole thing in an afternoon
        without paying for hosting, plugins or a developer.
      </p>
      <p>
        The steps below work for a tutor, a coach, a photographer, a personal trainer or anyone who sells time. We&apos;ll
        also cover what free plans usually leave out, so you know when paying a little starts to make sense.
      </p>

      <h2>Step 1: Choose a free booking tool</h2>
      <p>
        The booking tool does the hard part: showing open times, stopping double bookings and emailing confirmations.
        A few options with a real free tier, according to their own pricing pages:
      </p>
      <ul>
        <li>
          <strong>Cal.com:</strong> free for individuals, with unlimited booking links, unlimited connected calendars
          and Stripe or PayPal payments.
        </li>
        <li>
          <strong>Calendly Free:</strong> one event type and one connected calendar, with Calendly branding and no
          reminders.
        </li>
        <li>
          <strong>Google Calendar appointment schedules:</strong> a free Google account gets a single booking page.
          Email reminders, payments and checking more than one calendar need a paid Google plan.
        </li>
      </ul>
      <p>
        Pick the one that connects to the calendar you already use. If you have more than one calendar, such as a work
        Google calendar and a family iCloud calendar, check that the free plan can see both, or you&apos;ll get booked
        over personal plans. The <Link href="/blog/free-calendly-alternative">free Calendly alternatives</Link> post
        compares the free plans in more detail.
      </p>

      <h2>Step 2: Set up what people can book</h2>
      <p>
        Spend most of your time here. A clear booking page converts better than a pretty website with a confusing one.
      </p>
      <ol>
        <li>
          <strong>Create one appointment type per service.</strong> Name it the way a customer would, for example
          &ldquo;60-minute guitar lesson&rdquo; instead of &ldquo;Session A&rdquo;.
        </li>
        <li>
          <strong>Set your available hours.</strong> Only offer times you really want to work.
        </li>
        <li>
          <strong>Add a buffer</strong> of 10 to 15 minutes between appointments, so one running late doesn&apos;t
          ruin the next.
        </li>
        <li>
          <strong>Set minimum notice</strong>, such as 12 or 24 hours, so nobody books you for ten minutes from now.
        </li>
        <li>
          <strong>Ask one or two questions</strong> on the booking form, like what the client wants help with.
        </li>
        <li>
          <strong>Add the location</strong>: your address, a phone number, or a video meeting link.
        </li>
      </ol>
      <p>
        Not sure how many slots your week can hold? The{" "}
        <Link href="/tools/booking-capacity">booking capacity calculator</Link> works it out from your hours and
        appointment length.
      </p>

      <h2>Step 3: Decide if the booking page is your website</h2>
      <p>
        For many one-person businesses, the booking page is enough of a website. It has your name, your services, your
        prices and a calendar. Add a short description and a photo or logo if the tool allows, and share the link in
        your social bios, email signature and business listings.
      </p>
      <p>If you want a little more, such as an about section, reviews or a portfolio, build a simple free site:</p>
      <ol>
        <li>
          Pick a free site builder. Google Sites is free with a Google account, and most hosted builders offer a free
          plan on their own subdomain.
        </li>
        <li>
          Keep it to one page: a headline saying what you do and for whom, three short service descriptions with
          prices, a few reviews, and your contact details.
        </li>
        <li>
          Add a large <strong>Book now</strong> button near the top that links to your booking page.
        </li>
        <li>
          If your booking tool offers an embed code and your builder accepts one, paste the calendar right into the
          page so visitors book without leaving.
        </li>
        <li>Publish, then open the page on your phone and make a test booking from start to finish.</li>
      </ol>

      <h2>Step 4: Make the free booking website work for you</h2>
      <ul>
        <li>
          <strong>Test as a customer.</strong> Book a slot under a different email and read every message the client
          receives.
        </li>
        <li>
          <strong>Put the link everywhere.</strong> Google Business Profile, Instagram bio, WhatsApp status, invoices.
          Every place someone could ask &ldquo;when are you free?&rdquo;.
        </li>
        <li>
          <strong>Watch for no-shows.</strong> If they become a problem, turn on reminders or take a deposit. Both
          often need a paid plan.
        </li>
        <li>
          <strong>Add a custom domain later.</strong> A free subdomain is fine to start. A domain costs a little each
          year and looks more professional once business picks up.
        </li>
      </ul>

      <h2>What free plans usually leave out</h2>
      <p>
        Free tiers are built to get you started, so expect limits: one service type, one connected calendar, the
        tool&apos;s branding on your page, or no reminders and payments. Those matter more as bookings grow.
      </p>
      <p>
        TimeIQ isn&apos;t free forever, but it&apos;s close: your first 7 meetings are free with no card, then it&apos;s
        $19 a year for the first 100 founding members and $29 a year after. That covers one booking link that checks
        every calendar you connect (Google, Outlook, iCloud and any iCal link), buffers, minimum notice, daily limits,
        email reminders, Stripe payments, a website embed and your own name and logo on the page. It doesn&apos;t send
        text reminders or create video links, so you paste your own Zoom or Meet link.
      </p>

      <h2>Frequently asked questions</h2>
      <h3>Do I need a website to take online bookings?</h3>
      <p>
        No. A booking page link works on its own. A website helps when people want to learn about you before booking.
      </p>
      <h3>Can I take payments on a free booking website?</h3>
      <p>
        Sometimes. Cal.com&apos;s free plan includes Stripe and PayPal. Calendly and Google Calendar keep payments on
        paid plans.
      </p>
      <h3>How long does it take to set up?</h3>
      <p>
        A booking page takes about 20 minutes. A simple one-page site with a Book now button takes an hour or two.
      </p>
      <p>
        Ready to try it? <Link href="/#start">Start free</Link> and share your booking link today.
      </p>
    </>
  ),
};
