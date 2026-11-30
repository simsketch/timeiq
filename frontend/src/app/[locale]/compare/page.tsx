import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell, PageIntro, TimeIQCta } from "@/components/marketing-shell";
import { COMPETITORS } from "@/components/compare/competitors";

export const metadata: Metadata = {
  title: "TimeIQ vs Calendly, Cal.com and others | TimeIQ",
  description: "How TimeIQ compares with Calendly, Cal.com, Acuity, SavvyCal and Doodle on price, calendars and AI scheduling.",
  alternates: { canonical: "https://timeiq.app/compare" },
};

export default function CompareIndex() {
  return (
    <MarketingShell>
      <div className="container mx-auto px-6 pb-20 pt-8 lg:px-10">
        <PageIntro eyebrow="Compare" title="TimeIQ next to the scheduling tools you know.">
          Side-by-side comparisons on price, calendars and AI scheduling, with what each tool does better.
        </PageIntro>
        <div className="grid max-w-3xl gap-4">
          {COMPETITORS.map((c) => (
            <Link key={c.slug} href={`/compare/${c.slug}`} className="glass glass-hover rounded-[1.25rem] p-6">
              <h2 className="text-xl font-semibold tracking-tight">TimeIQ vs {c.name}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.summary}</p>
            </Link>
          ))}
        </div>
        <div className="mt-16"><TimeIQCta /></div>
      </div>
    </MarketingShell>
  );
}
