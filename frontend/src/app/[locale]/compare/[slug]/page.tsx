import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingShell, TimeIQCta } from "@/components/marketing-shell";
import { COMPETITORS, CHECKED_ON, competitorBySlug } from "@/components/compare/competitors";

export function generateStaticParams() {
  return COMPETITORS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = competitorBySlug((await params).slug);
  if (!c) return {};
  const url = `https://timeiq.app/compare/${c.slug}`;
  const title = `TimeIQ vs ${c.name}: ${c.headline}`;
  return {
    title: `${title} | TimeIQ`,
    description: c.summary,
    alternates: { canonical: url },
    openGraph: { title, description: c.summary, url, images: ["/og.png"] },
    twitter: { title, description: c.summary },
  };
}

export default async function ComparePage({ params }: { params: Promise<{ slug: string }> }) {
  const c = competitorBySlug((await params).slug);
  if (!c) notFound();
  const checked = new Date(`${CHECKED_ON}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <MarketingShell>
      <div className="container mx-auto px-6 pb-20 pt-8 lg:px-10">
        <Link href="/compare" className="text-sm text-muted-foreground hover:text-foreground">← All comparisons</Link>
        <header className="mt-6 max-w-3xl">
          <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">TimeIQ vs {c.name}</div>
          <h1 className="mt-3 font-display text-4xl leading-[1.08] tracking-[-0.025em] sm:text-5xl text-balance">{c.headline}</h1>
          <p className="mt-5 text-lg text-muted-foreground text-pretty">{c.summary}</p>
        </header>

        <div className="mt-10 max-w-4xl overflow-x-auto rounded-[1.25rem] border bg-background/70">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="p-4 font-medium">&nbsp;</th>
                <th scope="col" className="p-4 font-medium text-foreground">TimeIQ</th>
                <th scope="col" className="p-4 font-medium">{c.name}</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map(([feature, ours, theirs]) => (
                <tr key={feature} className="border-b last:border-0 align-top">
                  <th scope="row" className="p-4 font-medium">{feature}</th>
                  <td className="p-4">{ours}</td>
                  <td className="p-4 text-muted-foreground">{theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-4xl text-xs text-muted-foreground">
          {c.name} details are from its own website as of {checked}. Prices change, so check{" "}
          <a href={c.pricingUrl} className="underline underline-offset-2" target="_blank" rel="noopener noreferrer">{c.name}&apos;s pricing</a>{" "}
          for the latest.
        </p>

        <div className="mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
          <section className="rounded-[1.25rem] border bg-background/70 p-6">
            <h2 className="text-lg font-semibold">Where TimeIQ is different</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed">{c.weWin.map((w) => <li key={w}>{w}</li>)}</ul>
          </section>
          <section className="rounded-[1.25rem] border bg-background/70 p-6">
            <h2 className="text-lg font-semibold">Where {c.name} is the better fit</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">{c.theyWin.map((w) => <li key={w}>{w}</li>)}</ul>
          </section>
        </div>
        <div className="mt-16"><TimeIQCta /></div>
      </div>
    </MarketingShell>
  );
}
