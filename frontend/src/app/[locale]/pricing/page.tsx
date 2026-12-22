import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PublicPricing } from "@/components/billing/public-pricing";
import { BwFooter } from "@/components/landing/bw/bw-footer";
import { BwHeader } from "@/components/landing/bw/bw-header";
import { bwFonts } from "@/components/landing/bw/fonts";
import { pageMeta } from "@/lib/site-metadata";
import "@/components/landing/bw/bw.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pricing.meta");
  return pageMeta("/pricing", t("title"), t("description"));
}

const FAQ = ["free", "get", "cheap", "after", "cancel"] as const;

export default function PricingPage() {
  const t = useTranslations("pricing");
  return (
    <div className={`bw ${bwFonts} min-h-screen`}>
      <BwHeader />
      <main className="bw-wrap flex flex-col gap-16 pb-20">
        <section className="bw-tray flex flex-col items-center gap-12 px-5 py-14 sm:px-10 lg:py-20">
          <div className="flex max-w-[760px] flex-col items-center gap-5 text-center">
            <h1 className="bw-d text-[clamp(41px,6vw,84px)] font-extrabold leading-[0.95] tracking-[-0.055em]">
              <span className="block">{t("title")}</span>{" "}
              <span className="block">{t("accent")}</span>
            </h1>
            <p className="bw-sub max-w-[560px] text-[18px] leading-7">{t("intro")}</p>
          </div>
          <div className="w-full max-w-[920px]"><PublicPricing variant="bw" /></div>
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {FAQ.map((key) => (
            <div key={key} className="bw-tray flex flex-col gap-2 p-7">
              <h2 className="bw-d text-[19px] font-bold leading-6 tracking-[-0.02em]">{t(`faq.${key}.q`)}</h2>
              <p className="text-[16px] leading-[25px] text-[var(--bw-muted)]">{t(`faq.${key}.a`)}</p>
            </div>
          ))}
        </section>
      </main>
      <BwFooter />
    </div>
  );
}
