import type { Metadata } from "next";

export const SITE = "https://timeiq.app";
export const SITE_TITLE = "TimeIQ - Meetings that book themselves. Just say the word.";
export const SITE_DESCRIPTION =
  "TimeIQ is the AI for scheduling. Say “lunch with Sam Friday” and it’s booked, invites sent. One booking link checks Google, Outlook and iCloud, so you’re never double-booked. Your first 3 meetings are free, then $19 a year.";

/** The site's Open Graph block. It has no url: pages inherit it, and each would claim to be the homepage. */
export const SITE_OG = {
  type: "website",
  siteName: "TimeIQ",
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  images: [{ url: "/og.png?v=2", width: 1200, height: 630, alt: "TimeIQ: meetings that book themselves. Just say the word." }],
} satisfies Metadata["openGraph"];

/**
 * Canonical link and og:url for the page at `path`, with its title and description when it has its own.
 * Every language is served at the same address, so there is one canonical per page.
 * A page's openGraph replaces the layout's whole block, so the site's block is spread back in.
 */
export function pageMeta(path: string, title?: string, description?: string): Metadata {
  const own = { ...(title && { title }), ...(description && { description }) };
  return {
    ...own,
    alternates: { canonical: SITE + path },
    openGraph: { ...SITE_OG, ...own, url: SITE + path },
    // Without this a shared link's card would carry the homepage's title under the page's own.
    ...(title && { twitter: { card: "summary_large_image", title, description: description ?? SITE_DESCRIPTION, images: ["/og.png?v=2"] } }),
  };
}
