import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell, PageIntro, TimeIQCta } from "@/components/marketing-shell";
import { COMPETITORS, US, US_GLANCE, score } from "@/components/compare/competitors";

export const metadata: Metadata = {
  title: "Calendly alternatives compared: TimeIQ vs Calendly, Cal.com, Reclaim and more | TimeIQ",
  description:
    "Calendly alternatives side by side: TimeIQ, Cal.com, Acuity, SavvyCal, Doodle, OneCal, CalendarBridge and Reclaim on price, calendars and AI scheduling, with sources.",
  alternates: { canonical: "https://timeiq.app/compare" },
};

export default function CompareIndex() {
  const us = score(US);
  return (
    <MarketingShell>
      <div lang="en" className="container mx-auto max-w-6xl px-6 pb-20 pt-8 lg:px-10">
        <PageIntro eyebrow="Compare" title="Calendly alternatives, compared honestly.">
          TimeIQ next to the scheduling tools you know, on {us.total} features: price, calendars, AI scheduling and
          team features. Every competitor fact links to the competitor&apos;s own page, and each comparison says where
          they fit better.
        </PageIntro>
        <div className="overflow-hidden rounded-[1.5rem] border bg-background/80">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sr-only md:not-sr-only">
              <tr className="bg-muted/60">
                <th scope="col" className="px-5 py-3 font-semibold">Tool</th>
                <th scope="col" className="px-5 py-3 font-semibold">Pricing</th>
                <th scope="col" className="px-5 py-3 font-semibold">Best for</th>
                <th scope="col" className="px-5 py-3 font-semibold">Features</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              <tr className="block bg-[#fff1e8] px-5 py-4 md:table-row md:p-0">
                <th scope="row" className="block font-semibold md:table-cell md:px-5 md:py-4">TimeIQ</th>
                <td className="block md:table-cell md:px-5 md:py-4">{US_GLANCE.pricing}</td>
                <td className="block md:table-cell md:px-5 md:py-4">{US_GLANCE.bestFor}</td>
                <td className="block font-semibold md:table-cell md:px-5 md:py-4">{us.yes}/{us.total}</td>
              </tr>
              {COMPETITORS.map((c) => {
                const s = score(c.marks);
                return (
                  <tr key={c.slug} className="block px-5 py-4 md:table-row md:p-0">
                    <th scope="row" className="block md:table-cell md:px-5 md:py-4">
                      <Link href={`/compare/${c.slug}`} className="font-semibold text-[#b34409] underline-offset-2 hover:underline">
                        TimeIQ vs {c.name}
                      </Link>
                    </th>
                    <td className="block text-muted-foreground md:table-cell md:px-5 md:py-4">{c.glance.pricing}</td>
                    <td className="block text-muted-foreground md:table-cell md:px-5 md:py-4">{c.glance.bestFor}</td>
                    <td className="block md:table-cell md:px-5 md:py-4">{s.yes}/{s.total}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          The feature count includes only features each tool fully offers. Each comparison also shows the ones with limits, with notes.
        </p>
        <div className="mt-16"><TimeIQCta /></div>
      </div>
    </MarketingShell>
  );
}
