import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import { LanguagePicker } from "@/components/language-picker";
import { HeaderAuthLinks } from "@/components/landing/header-auth-links";

/** Header, footer and background shared by the public pages (tools, blog, compare, assistants). */
export function MarketingShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("shell");
  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* The homepage's clock still, faded into the page, so every page opens like the homepage. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[34rem] [mask-image:linear-gradient(to_bottom,black_35%,transparent)]">
        <div className="h-full w-full bg-[url(/clock/poster.webp)] bg-cover bg-[70%_40%] opacity-70" />
        <div className="absolute inset-0 bg-[radial-gradient(120%_100%_at_0%_100%,rgb(232_233_236/0.95),rgb(232_233_236/0.7)_45%,rgb(232_233_236/0.25))]" />
      </div>
      <header className="landing-nav relative z-10" style={{ color: "#141414" }}>
        <div className="container mx-auto flex items-center justify-between gap-2 px-4 py-4 sm:px-6 lg:px-10">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoIcon />
            <span className="text-lg font-semibold tracking-tight sm:text-xl">TimeIQ</span>
          </Link>
          <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-6 whitespace-nowrap text-[15px] lg:flex">
            <Link href="/compare" className="transition-opacity hover:opacity-70">{t("compare")}</Link>
            <Link href="/#pricing" className="transition-opacity hover:opacity-70">{t("pricing")}</Link>
            <Link href="/tools" className="hidden transition-opacity hover:opacity-70 xl:inline">{t("freeTools")}</Link>
            <Link href="/blog" className="hidden transition-opacity hover:opacity-70 xl:inline">{t("blog")}</Link>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2"><HeaderAuthLinks onDark /></div>
        </div>
      </header>
      <main className="relative z-10">{children}</main>
      <footer className="relative z-10 border-t border-foreground/5">
        <div className="container mx-auto flex flex-wrap items-center justify-between gap-4 px-4 py-10 text-sm text-muted-foreground sm:px-6 lg:px-10">
          <span>{t("copyright")}</span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/tools" className="hover:text-foreground">{t("freeTools")}</Link>
            <Link href="/blog" className="hover:text-foreground">{t("blog")}</Link>
            <Link href="/compare" className="hover:text-foreground">{t("compare")}</Link>
            <Link href="/mcp" className="hover:text-foreground">{t("assistants")}</Link>
            <Link href="/privacy" className="hover:text-foreground">{t("privacy")}</Link>
            <Link href="/terms" className="hover:text-foreground">{t("terms")}</Link>
            <LanguagePicker />
          </div>
        </div>
      </footer>
    </div>
  );
}

/** The TimeIQ pitch at the bottom of every tool and post. */
export function TimeIQCta({ heading, body }: { heading?: string; body?: string }) {
  const t = useTranslations("shell.cta");
  return (
    <div className="relative overflow-hidden rounded-[1.75rem] bg-[#141414] p-8 text-center sm:p-12">
      <div className="relative mx-auto max-w-2xl">
        <h2 className="text-3xl font-semibold tracking-[-0.02em] text-white sm:text-4xl text-balance">
          {heading ?? t("heading")}
        </h2>
        <p className="mt-4 text-white/75 text-pretty">
          {body ?? t("body")}
        </p>
        <Link href="/#start" className="ch-cta mt-7">
          {t("button")}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

export function PageIntro({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-10 max-w-3xl">
      <div className="mb-4 text-sm font-medium text-[#b34409]">{eyebrow}</div>
      <h1 className="text-4xl font-semibold leading-[1.02] tracking-[-0.035em] sm:text-5xl text-balance">{title}</h1>
      {children && <div className="mt-5 text-lg font-medium leading-relaxed text-[#3f3f46] text-pretty">{children}</div>}
    </div>
  );
}
