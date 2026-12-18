import { useTranslations } from "next-intl";
import type { Headline } from "@/components/landing/headlines";
import { BwLanding } from "@/components/landing/bw/bw-landing";

export function LandingPage({ headline: source }: { headline: Headline }) {
  const th = useTranslations("headlines");
  // Variant ids stay English for ad tracking; only the words shown are translated.
  const headline = { ...source, lead: th(`${source.id}.lead` as Parameters<typeof th>[0]), accent: th(`${source.id}.accent` as Parameters<typeof th>[0]) };
  return <BwLanding headline={headline} />;
}
