import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { Check, Minus, X } from "lucide-react";
import { MarketingShell, TimeIQCta } from "@/components/marketing-shell";
import { SchedulingStory } from "@/components/landing/scheduling-story";
import { ClientMessages } from "@/i18n/client-messages";
import {
  CHECKED_ON,
  COMPETITORS,
  GLANCE_ROWS,
  GROUPS,
  TIMEIQ_PRICE,
  US,
  US_GLANCE,
  competitorBySlug,
  score,
  type Cell,
} from "@/components/compare/competitors";

const ORANGE = "text-[#b34409]";

export function generateStaticParams() {
  return COMPETITORS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = competitorBySlug((await params).slug);
  if (!c) return {};
  const url = `https://timeiq.app/compare/${c.slug}`;
  const title = `TimeIQ vs ${c.name}: features, pricing and the best ${c.name} alternative`;
  const description = `${c.summary} ${GROUPS.reduce((n, g) => n + g.features.length, 0)} features compared side by side.`;
  return {
    title: `TimeIQ vs ${c.name} (2026): ${c.name} alternative compared | TimeIQ`,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: ["/og.png?v=2"] },
    twitter: { title, description },
  };
}

function MarkCell({ cell, name }: { cell: Cell; name: string }) {
  const icon =
    cell.mark === "yes" ? (
      <Check className="size-4 text-[#b34409]" aria-label="Included" />
    ) : cell.mark === "partial" ? (
      <Minus className="size-4 text-amber-600" aria-label="With limits: only part of it, or only on some plans" />
    ) : (
      <X className="size-4 text-muted-foreground/60" aria-label="Not found" />
    );
  return (
    <td className="block px-5 pb-3 sm:table-cell sm:py-3 sm:align-top">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:hidden">{name} </span>
      <span className="inline-flex items-start gap-2">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <span className="text-sm text-muted-foreground">
          {cell.note || (cell.mark === "yes" ? "Included" : cell.mark === "no" ? "Not offered" : "")}
        </span>
      </span>
    </td>
  );
}

export default async function ComparePage({ params }: { params: Promise<{ slug: string }> }) {
  const c = competitorBySlug((await params).slug);
  if (!c) notFound();
  const checked = new Date(`${CHECKED_ON}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const us = score(US);
  const them = score(c.marks);
  // Competitor "no" marks mean we found no mention on their public pages; say so instead of "Not offered".
  const theirMarks = Object.fromEntries(
    Object.entries(c.marks).map(([k, v]) => [k, v.mark === "no" && !v.note ? { ...v, note: "No mention found" } : v]),
  ) as typeof c.marks;
  const faq = [
    { q: `Can I switch from ${c.name} without losing bookings?`, a: c.switching },
    { q: `How much does TimeIQ cost compared with ${c.name}?`, a: `TimeIQ: ${TIMEIQ_PRICE}. ${c.name}: ${c.pricing}` },
    { q: `Does TimeIQ work with the calendars I use with ${c.name}?`, a: `TimeIQ checks ${US_GLANCE.calendars}. ${c.name}: ${c.glance.calendars}.` },
    {
      q: "Is TimeIQ a good fit for teams?",
      a: `TimeIQ is built around one person's schedule. It finds times with groups and runs meeting polls, and it has no round robin, routing forms or shared team admin. ${c.fit}`,
    },
  ];
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Compare", item: "https://timeiq.app/compare" },
        { "@type": "ListItem", position: 2, name: `TimeIQ vs ${c.name}`, item: `https://timeiq.app/compare/${c.slug}` },
      ],
    },
  ];

  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div lang="en" className="container mx-auto max-w-6xl px-6 pb-20 pt-8 lg:px-10">
        <Link href="/compare" className="text-sm text-muted-foreground hover:text-foreground">← All comparisons</Link>

        <div className="mt-6 grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
          <header>
            <div className={`text-sm font-medium ${ORANGE}`}>TimeIQ vs {c.name}</div>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.02] tracking-[-0.035em] first-letter:uppercase sm:text-5xl text-balance">
              {c.headline}
            </h1>
            <p className="mt-5 text-lg text-muted-foreground text-pretty">{c.summary}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/#start" className="rounded-full bg-[#f26a1b] px-6 py-3 text-sm font-semibold text-[var(--bw-ink)] hover:bg-[#d95c12]">
                Start free
              </Link>
              <a href="#features" className="rounded-full border bg-background px-6 py-3 text-sm font-semibold hover:bg-muted">
                See the comparison
              </a>
            </div>
          </header>
          <div className="rounded-[1.75rem] border bg-background/80 p-6 shadow-sm">
            <div className="text-sm text-muted-foreground">{us.total} features compared side by side</div>
            {[
              { name: "TimeIQ", s: us, bar: "bg-[#f26a1b]" },
              { name: c.name, s: them, bar: "bg-foreground/30" },
            ].map((r) => (
              <div key={r.name} className="mt-5">
                <div className="flex items-baseline justify-between">
                  <span className="font-semibold">{r.name}</span>
                  <span className="text-2xl font-semibold tracking-tight">
                    {r.s.yes}
                    <span className="text-base text-muted-foreground">/{r.s.total}</span>
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full ${r.bar}`} style={{ width: `${(r.s.yes / r.s.total) * 100}%` }} />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">Plus {r.s.partial} more with limits</div>
              </div>
            ))}
          </div>
        </div>

        <section aria-labelledby="price" className="mt-14 grid gap-4 rounded-[1.75rem] border bg-background/70 p-6 md:grid-cols-2 md:p-8">
          <h2 id="price" className="sr-only">Pricing</h2>
          <div>
            <div className={`text-sm font-medium ${ORANGE}`}>TimeIQ</div>
            <p className="mt-2 text-lg font-semibold tracking-tight">{TIMEIQ_PRICE}.</p>
            <Link href="/#pricing" className="mt-2 inline-block text-sm underline underline-offset-2">See pricing</Link>
          </div>
          <div>
            <div className="text-sm font-medium text-muted-foreground">{c.name}</div>
            <p className="mt-2 text-lg tracking-tight">{c.pricing}</p>
            <a href={c.pricingUrl} target="_blank" rel="nofollow noopener noreferrer" className="mt-2 inline-block text-sm underline underline-offset-2">
              {c.name}&apos;s pricing
            </a>
          </div>
        </section>

        <section aria-labelledby="features" id="features" className="mt-16 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-3xl font-semibold tracking-[-0.03em]">TimeIQ and {c.name}, feature by feature</h2>
            <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Check className="size-3.5 text-[#b34409]" /> Included</span>
              <span className="inline-flex items-center gap-1"><Minus className="size-3.5 text-amber-600" /> With limits (only part of it, or only on some plans)</span>
              <span className="inline-flex items-center gap-1"><X className="size-3.5" /> Not offered, or no mention on their site</span>
            </div>
          </div>
          <div className="mt-6 overflow-hidden rounded-[1.5rem] border bg-background/80">
            <table className="w-full border-collapse text-left">
              <thead className="sr-only sm:not-sr-only">
                <tr className="bg-muted/60 text-sm">
                  <th scope="col" className="w-[30%] px-5 py-3 font-semibold">Feature</th>
                  <th scope="col" className="w-[35%] px-5 py-3 font-semibold">TimeIQ</th>
                  <th scope="col" className="px-5 py-3 font-semibold">{c.name}</th>
                </tr>
              </thead>
              {GROUPS.map((g) => (
                <tbody key={g.label} className="divide-y">
                  <tr>
                    <th colSpan={3} scope="colgroup" className={`block bg-muted/30 px-5 py-2 text-xs font-semibold uppercase tracking-wider sm:table-cell ${ORANGE}`}>
                      {g.label}
                    </th>
                  </tr>
                  {g.features.map(([id, label]) => (
                    <tr key={id} className="block py-2 sm:table-row sm:py-0">
                      <th scope="row" className="block px-5 pt-1 text-sm font-medium sm:table-cell sm:py-3 sm:align-top">{label}</th>
                      <MarkCell cell={US[id]} name="TimeIQ" />
                      <MarkCell cell={theirMarks[id]} name={c.name} />
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        </section>

        <section aria-labelledby="see-it" className="mt-16 grid items-center gap-8 rounded-[1.75rem] border bg-background/70 p-6 md:p-10 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 id="see-it" className="text-3xl font-semibold tracking-[-0.03em]">Say it. It&apos;s booked.</h2>
            <p className="mt-3 text-muted-foreground">
              Type or speak a request like &ldquo;lunch with Sam Friday&rdquo;. TimeIQ checks every calendar you connected,
              finds a time that works and sends the invites. Or CC agent@timeiq.app on any email thread.
            </p>
          </div>
          <div lang={await getLocale()} className="min-w-0">
            <ClientMessages namespaces={["auth"]}>
              <SchedulingStory />
            </ClientMessages>
          </div>
        </section>

        <section aria-labelledby="glance" className="mt-16">
          <h2 id="glance" className="text-2xl font-semibold tracking-tight">At a glance</h2>
          <div className="mt-5 overflow-hidden rounded-[1.5rem] border bg-background/80">
            <table className="w-full border-collapse text-left">
              <thead className="sr-only sm:not-sr-only">
                <tr className="bg-muted/60 text-sm">
                  <th scope="col" className="w-1/5 px-5 py-3 font-semibold text-muted-foreground">Topic</th>
                  <th scope="col" className="px-5 py-3 font-semibold">TimeIQ</th>
                  <th scope="col" className="px-5 py-3 font-semibold">{c.name}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {GLANCE_ROWS.map(([key, label]) => (
                  <tr key={key} className="block px-5 py-4 sm:table-row sm:p-0">
                    <th scope="row" className="block pb-2 text-sm font-semibold text-muted-foreground sm:table-cell sm:px-5 sm:py-4 sm:align-top">{label}</th>
                    <td className="block pb-2 font-medium sm:table-cell sm:px-5 sm:py-4 sm:align-top">{US_GLANCE[key]}</td>
                    <td className="block text-muted-foreground sm:table-cell sm:px-5 sm:py-4 sm:align-top">{c.glance[key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="mt-16 grid gap-6 md:grid-cols-2">
          <section aria-labelledby="adds" className="rounded-[1.75rem] bg-[#fff1e8] p-7 md:p-9">
            <h2 id="adds" className="text-2xl font-semibold tracking-tight">What TimeIQ brings</h2>
            <ul className="mt-5 space-y-3">
              {c.adds.map((a) => (
                <li key={a} className="flex gap-3 font-medium">
                  <Check className="mt-1 size-4 shrink-0 text-[#b34409]" />
                  {a}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="fit" className="rounded-[1.75rem] border bg-background/80 p-7 md:p-9">
            <h2 id="fit" className="text-2xl font-semibold tracking-tight">Where {c.name} may fit better</h2>
            <p className="mt-4 text-muted-foreground">{c.fit}</p>
          </section>
        </div>

        <section aria-labelledby="faq" className="mt-16 max-w-3xl">
          <h2 id="faq" className="text-2xl font-semibold tracking-tight">Questions about switching</h2>
          <div className="mt-5 divide-y rounded-[1.5rem] border bg-background/80">
            {faq.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {f.q}
                  <span className="text-xl text-muted-foreground transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="mt-16"><TimeIQCta heading={`Moving from ${c.name}?`} body="Connect your calendars, copy your meeting types and swap your link. Your first 3 meetings are free." /></div>

        <section aria-labelledby="sources" className="mt-16 max-w-3xl space-y-3 text-sm text-muted-foreground">
          <p>
            {c.name} details come from its own website and app store listings, checked on {checked}. Spot something out of
            date?{" "}
            <a href={`mailto:hello@timeiq.app?subject=${encodeURIComponent(`TimeIQ vs ${c.name} correction`)}`} className={`font-semibold underline underline-offset-2 ${ORANGE}`}>
              Tell us
            </a>
            .
          </p>
          <h2 id="sources" className="font-semibold text-foreground">Sources</h2>
          <ul className="space-y-1">
            {c.sources.map((url) => (
              <li key={url} className="break-all">
                <a href={url} rel="nofollow noopener noreferrer" target="_blank" className="underline underline-offset-2 hover:text-foreground">
                  {url.replace(/^https:\/\/(www\.)?/, "")}
                </a>
              </li>
            ))}
          </ul>
        </section>

        <nav aria-labelledby="others" className="mt-12">
          <h2 id="others" className="text-lg font-semibold">Other comparisons</h2>
          <ul className="mt-3 flex flex-wrap gap-3">
            {COMPETITORS.filter((x) => x.slug !== c.slug).map((x) => (
              <li key={x.slug}>
                <Link href={`/compare/${x.slug}`} className={`inline-block rounded-full border bg-background px-5 py-2.5 text-sm font-semibold ${ORANGE} hover:border-foreground/30`}>
                  TimeIQ vs {x.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </MarketingShell>
  );
}
