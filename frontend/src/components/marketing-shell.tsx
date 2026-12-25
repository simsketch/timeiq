/* eslint-disable @next/next/no-html-link-for-pages -- full page loads into the Clerk sign-up page are deliberate */
import { useLocale, useTranslations } from "next-intl";
import { BwFooter } from "@/components/landing/bw/bw-footer";
import { BwHeader } from "@/components/landing/bw/bw-header";
import { bwFonts } from "@/components/landing/bw/fonts";
import "@/components/landing/bw/bw.css";

/** Header, footer and type shared by the public pages (tools, blog, compare, assistants), in the Block week look. */
export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={`bw ${bwFonts} min-h-screen`}>
      <BwHeader />
      <main className="relative">{children}</main>
      <BwFooter />
    </div>
  );
}

/** The TimeIQ pitch at the bottom of every tool and post: a tray with the one orange button. */
export function TimeIQCta({ heading, body }: { heading?: string; body?: string }) {
  const t = useTranslations("shell.cta");
  return (
    <div lang={useLocale()} className="bw-tray p-8 text-center sm:p-12">
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-4">
        <h2 className="bw-h3">{heading ?? t("heading")}</h2>
        <p className="bw-sub">{body ?? t("body")}</p>
        <a href="/sign-up" className="bw-btn bw-btn--free mt-3">{t("button")}</a>
      </div>
    </div>
  );
}

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-10 max-w-3xl">
      <div className="bw-label mb-4 text-[var(--bw-muted)]">{eyebrow}</div>
      <h1 className="bw-h1">{title}</h1>
      {children && <div className="bw-sub mt-5 text-[18px] leading-7">{children}</div>}
    </div>
  );
}
