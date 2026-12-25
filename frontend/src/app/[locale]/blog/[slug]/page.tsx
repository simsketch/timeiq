import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingShell, TimeIQCta } from "@/components/marketing-shell";
import { postBySlug, publishedPosts } from "@/components/blog/posts";

// Hourly, so a scheduled post goes live on its date without a deploy.
export const revalidate = 3600;

export function generateStaticParams() {
  return publishedPosts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = postBySlug((await params).slug);
  if (!post) return {};
  const url = `https://timeiq.app/blog/${post.slug}`;
  const images = [{ url: post.image, width: 1200, height: 630, alt: post.imageAlt }];
  return {
    title: `${post.title} | TimeIQ`,
    description: post.description,
    keywords: [post.keyword],
    alternates: { canonical: url },
    openGraph: { type: "article", title: post.title, description: post.description, url, publishedTime: post.date, images },
    twitter: { card: "summary_large_image", title: post.title, description: post.description, images: [post.image] },
  };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = postBySlug((await params).slug);
  if (!post) notFound();
  const date = new Date(`${post.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const related = publishedPosts().filter((p) => p.slug !== post.slug).slice(0, 3);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    image: `https://timeiq.app${post.image}`,
    keywords: post.keyword,
    datePublished: post.date,
    author: { "@type": "Organization", name: "TimeIQ" },
    publisher: { "@type": "Organization", name: "TimeIQ", url: "https://timeiq.app" },
    mainEntityOfPage: `https://timeiq.app/blog/${post.slug}`,
  };
  return (
    <MarketingShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div lang="en" className="container mx-auto px-6 pb-20 pt-8 lg:px-10">
        <Link href="/blog" className="text-sm text-muted-foreground hover:text-foreground">← All posts</Link>
        <header className="mt-6 max-w-3xl">
          <div className="text-sm font-medium text-[#b34409]">{date} · {post.minutes} min read</div>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-5xl text-balance">{post.title}</h1>
          <p className="mt-5 text-lg text-muted-foreground text-pretty">{post.description}</p>
        </header>
        <Image
          src={post.image}
          alt={post.imageAlt}
          width={1200}
          height={630}
          sizes="(min-width: 1024px) 48rem, 100vw"
          className="mt-8 aspect-[1200/630] w-full max-w-3xl rounded-[1.25rem] border object-cover"
        />
        <article className="article mt-10">{post.body}</article>

        {/* The lead magnet: the meeting cost report, emailed free from the calculator. */}
        <aside className="mt-14 max-w-3xl rounded-[1.5rem] bg-[#fff1e8] p-6 sm:p-8">
          <div className="text-sm font-medium text-[#b34409]">Free report</div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">What do your meetings really cost?</h2>
          <p className="mt-2 text-muted-foreground">
            Put in your team size, salaries and meeting length. We&apos;ll email you the yearly cost and five ways to cut it.
          </p>
          <Link href="/tools/meeting-cost#report" className="mt-5 inline-block rounded-full bg-[#f26a1b] px-6 py-3 text-sm font-semibold text-[var(--bw-ink)] hover:bg-[#d95c12]">
            Get my meeting cost report
          </Link>
        </aside>

        {related.length > 0 && (
          <nav aria-labelledby="related" className="mt-16">
            <h2 id="related" className="text-xl font-semibold tracking-tight">Keep reading</h2>
            <ul className="mt-4 grid gap-4 sm:grid-cols-3">
              {related.map((p) => (
                <li key={p.slug}>
                  <Link href={`/blog/${p.slug}`} className="block overflow-hidden rounded-[1.25rem] border bg-background/80 hover:shadow-md">
                    <Image src={p.image} alt={p.imageAlt} width={1200} height={630} sizes="(min-width: 640px) 33vw, 100vw" className="aspect-[1200/630] w-full object-cover" />
                    <div className="p-4 text-sm font-semibold leading-snug">{p.title}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="mt-16"><TimeIQCta /></div>
      </div>
    </MarketingShell>
  );
}
