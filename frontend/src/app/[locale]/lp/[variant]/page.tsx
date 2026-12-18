import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getTranslations } from "next-intl/server";
import { AD_PAGES, HEADLINES, HEADLINE_VARIANTS, type HeadlineVariant } from "@/components/landing/headlines";
import { BwAdLanding } from "@/components/landing/bw/bw-ad-landing";

// Ad visitors reach these through a rewrite of "/", so the address bar keeps "/".
export const dynamicParams = false;

export function generateStaticParams() {
  return HEADLINE_VARIANTS.map((variant) => ({ variant }));
}

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: false, follow: true },
};

export default async function HeadlineVariantPage({ params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  const source = HEADLINES[variant as HeadlineVariant];
  if (AD_PAGES.includes(variant)) {
    const th = await getTranslations("headlines");
    return <BwAdLanding headline={{ ...source, lead: th(`${source.id}.lead` as never), accent: th(`${source.id}.accent` as never) }} />;
  }
  return <LandingPage headline={source} />;
}
