import type { MetadataRoute } from "next";
import { publishedPosts } from "@/components/blog/posts";
import { TOOLS } from "@/components/tools/registry";
import { COMPETITORS } from "@/components/compare/competitors";

const SITE = "https://timeiq.app";

// Hourly, so each day's scheduled blog post is listed on its day.
export const revalidate = 3600;

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/pricing`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/mcp`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/tools`, changeFrequency: "monthly", priority: 0.8 },
    ...TOOLS.map((t) => ({ url: `${SITE}/tools/${t.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    { url: `${SITE}/compare`, changeFrequency: "monthly", priority: 0.7 },
    ...COMPETITORS.map((c) => ({ url: `${SITE}/compare/${c.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    { url: `${SITE}/blog`, changeFrequency: "weekly", priority: 0.7 },
    ...publishedPosts().map((p) => ({ url: `${SITE}/blog/${p.slug}`, lastModified: p.date, changeFrequency: "monthly" as const, priority: 0.6 })),
    { url: `${SITE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${SITE}/terms`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
