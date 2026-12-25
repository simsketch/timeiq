import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MarketingShell } from "@/components/marketing-shell";

// Each segment that can 404 re-exports this. In app/[locale] it would add the marketing fonts and CSS to every page, booking pages included.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell.notFound");
  return { title: t("metaTitle") };
}

export default async function NotFound() {
  const t = await getTranslations("shell.notFound");
  return (
    <MarketingShell>
      <div className="bw-wrap pb-20 pt-8">
        <div className="bw-tray flex flex-col items-center gap-5 px-5 py-16 text-center sm:px-10 lg:py-24">
          <div className="bw-label text-[var(--bw-muted)]">404</div>
          <h1 className="bw-h1">{t("title")}</h1>
          <p className="bw-sub max-w-[520px] text-[18px] leading-7">{t("body")}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-3">
            <Link href="/" className="bw-btn bw-btn--free">{t("home")}</Link>
            <Link href="/pricing" className="bw-btn bw-btn--line">{t("pricing")}</Link>
          </div>
        </div>
      </div>
    </MarketingShell>
  );
}
