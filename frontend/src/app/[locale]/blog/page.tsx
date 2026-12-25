import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell, PageIntro, TimeIQCta } from "@/components/marketing-shell";
import Image from "next/image";
import { publishedPosts } from "@/components/blog/posts";

// Hourly, so each day's scheduled post appears on its day.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Blog: calendars, scheduling and your time | TimeIQ",
  description: "Practical guides to booking links, calendars, time zones and getting paid for your time.",
  alternates: { canonical: "https://timeiq.app/blog" },
};

const fmt = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function BlogIndex() {
  const posts = publishedPosts();
  return (
    <MarketingShell>
      <div lang="en" className="container mx-auto px-6 pb-20 pt-8 lg:px-10">
        <PageIntro eyebrow="Blog" title="Calendars, scheduling and your time.">
          Practical guides for people who book their days: connecting every calendar, sharing availability across time
          zones, and getting paid for the hours.
        </PageIntro>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p, i) => (
            <Link key={p.slug} href={`/blog/${p.slug}`} className="group overflow-hidden rounded-[1.25rem] border bg-background/80 transition hover:shadow-md">
              <Image src={p.image} alt={p.imageAlt} width={1200} height={630} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[1200/630] w-full object-cover transition group-hover:scale-[1.02]" priority={i === 0} />
              <div className="p-5">
              <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                {fmt(p.date)} · {p.minutes} min read
              </div>
              <h2 className="mt-2 text-xl font-semibold tracking-tight text-balance">{p.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.description}</p>
              </div>
            </Link>
          ))}
        </div>
        <div className="mt-16"><TimeIQCta /></div>
      </div>
    </MarketingShell>
  );
}
