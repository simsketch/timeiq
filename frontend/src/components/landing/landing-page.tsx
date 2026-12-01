import type { CSSProperties } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Phone } from "lucide-react";
import { LogoIcon } from "@/components/logo";
import { LanguagePicker } from "@/components/language-picker";
import { AppStoreBadge, GooglePlayBadge, StoreBadges } from "@/components/app-store-badge";
import { PublicPricingCards } from "@/components/billing/pricing-card";
import { HeaderAuthLinks } from "@/components/landing/header-auth-links";
import type { Headline } from "@/components/landing/headlines";
import { GitHubIcon, GITHUB_URL } from "@/components/github-icon";
import { HeroScroll } from "@/components/landing/hero-scroll";
import { ClockHero } from "@/components/landing/clock-hero";

export function LandingPage({ headline: source, hero = "clock" }: { headline: Headline; hero?: "panel" | "clock" }) {
  const t = useTranslations("landing");
  const shell = useTranslations("shell");
  const th = useTranslations("headlines");
  // Variant ids stay English for ad tracking; only the words shown are translated.
  const headline = { ...source, lead: th(`${source.id}.lead` as Parameters<typeof th>[0]), accent: th(`${source.id}.accent` as Parameters<typeof th>[0]) };
  return (
    <div className="relative min-h-screen overflow-x-clip">

      {/* Dark text over the clock hero; light text over dark glass after scrolling. */}
      <header className={`landing-nav ${hero === "clock" ? "landing-nav--clock" : ""} sticky top-0 z-50`}>
        <div aria-hidden="true" className="landing-nav-bar absolute inset-x-0 top-0 h-full bg-[#050505]/70 backdrop-blur-xl border-b border-white/[0.06]" />
        <div className="relative container mx-auto px-4 sm:px-6 lg:px-10 py-4 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 group">
            <LogoIcon />
            <span className="text-lg sm:text-xl font-semibold tracking-tight text-inherit">
              TimeIQ
            </span>
          </Link>
          <nav className="hidden lg:flex absolute left-1/2 -translate-x-1/2 items-center gap-6 whitespace-nowrap text-[15px] font-medium">
            <Link href="/compare" className="hover:opacity-70 transition-opacity">
              {shell("compare")}
            </Link>
            <a href="#pricing" className="hover:opacity-70 transition-opacity">
              {shell("pricing")}
            </a>
            {/* Longer translations need the room at lg; both links are in the footer too. */}
            <Link href="/tools" className="hidden xl:inline hover:opacity-70 transition-opacity">
              {shell("freeTools")}
            </Link>
            <Link href="/blog" className="hidden xl:inline hover:opacity-70 transition-opacity">
              {shell("blog")}
            </Link>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t("nav.github")}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm hover:opacity-70 transition-opacity"
            >
              <GitHubIcon className="h-4 w-4" />
            </a>
            <HeaderAuthLinks onDark />
          </div>
        </div>
      </header>

      <main>
        {/* ================================================================
             HERO — copy on black, a silver panel that takes over on scroll
             and assembles the product around its first two cards
             ================================================================ */}
        {hero === "clock" ? (
          <ClockHero headline={headline} />
        ) : (
        <HeroScroll>
          <div className="hs-stage">
            <div className="hs-copy">
              <h1 className="reveal reveal-1 text-[2.6rem] sm:text-6xl xl:text-[4.25rem] font-normal leading-[1.08] tracking-[-0.01em] text-balance text-[#ededed]">
                <span className="block">{headline.lead}</span>
                <span className="block text-[#a3a3a3]">{headline.accent}</span>
              </h1>
              <p className="reveal reveal-2 mt-6 max-w-[27rem] text-[17px] leading-[1.45] text-[#a3a3a3] text-pretty">
                Forward a schedule, cc a thread, or ask Claude or ChatGPT.
                TimeIQ puts it on your calendar and books you when you&apos;re free.
              </p>
              <div className="reveal reveal-3 mt-9 flex flex-wrap justify-center gap-3">
                <Link
                  href="/#start"
                  className="inline-flex h-12 items-center rounded-md bg-white px-6 text-[15px] font-medium text-[#0a0a0a] transition-colors hover:bg-white/85"
                >
                  Start free
                </Link>
                <a
                  href="#try"
                  className="inline-flex h-12 items-center rounded-md border border-white/15 bg-[#111] px-6 text-[15px] font-medium text-white transition-colors hover:bg-[#1c1c1c]"
                >
                  Try the demo
                </a>
              </div>
              <div className="reveal reveal-3 mt-4">
                <StoreBadges placement="hero" />
              </div>
              <p className="reveal reveal-4 mt-5 text-[13px] text-[#737373]">
                First 7 meetings free, no card. Then $19 a year.
              </p>
              <div className="hs-works reveal reveal-5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#525252]">Works with</p>
                <ul className="mt-3 flex flex-wrap justify-center gap-x-7 gap-y-2 text-[15px] font-semibold tracking-tight text-[#6b6b6b]">
                  <li>Google Calendar</li>
                  <li>Outlook</li>
                  <li>iCloud</li>
                  <li>Claude</li>
                  <li>ChatGPT</li>
                </ul>
              </div>
            </div>

            <div className="hs-panel" aria-label="TimeIQ at a glance">
              <div aria-hidden className="hs-panel__bg" />

              <div className="hs-caption">
                <p className="text-xl font-medium text-white">Booked while you slept</p>
                <p className="mt-2 text-sm text-white/70">Your link fills the week. Your calendars stay clean.</p>
              </div>

              <div className="hs-bento">
                {/* Column 1: the two cards that start on the panel */}
                <div className="hs-card hs-a">
                  <p className="hs-label"><span className="hs-dot" />Next up</p>
                  <p className="mt-4 text-3xl font-medium text-white">Intro call</p>
                  <p className="mt-1 text-sm text-white/60">Aghil · Tue 9:00 – 9:30 AM</p>
                  <ul className="mt-5 space-y-2.5 text-[11px] font-semibold uppercase tracking-[0.08em]">
                    <li className="flex items-center gap-2 text-white/85"><span className="hs-dot" />Invite sent</li>
                    <li className="flex items-center gap-2 text-white/85"><span className="hs-dot" />Google Meet link</li>
                    <li className="flex items-center gap-2 text-white/30"><span className="hs-dot hs-dot--dim" />Reminder 1h before</li>
                  </ul>
                </div>
                <div className="hs-card hs-b">
                  <p className="hs-label">This week</p>
                  <p className="mt-3 text-3xl font-medium text-white">12 meetings <span className="align-middle text-xs text-white/60">▲ 3</span></p>
                  <svg viewBox="0 0 220 60" className="mt-4 h-14 w-full" aria-hidden>
                    <path d="M0 48 C 25 44, 35 30, 60 34 S 95 50, 120 36 S 160 14, 185 20 S 210 10, 220 8" fill="none" stroke="rgba(255,255,255,.7)" strokeWidth="1.5" />
                  </svg>
                </div>

                {/* Columns 2 and 3: assemble on scroll */}
                <div className="hs-card hs-late">
                  <p className="hs-label">Your calendars</p>
                  <div className="mt-4 flex items-baseline gap-8">
                    <p><span className="text-3xl font-medium text-white">4</span><span className="block text-xs text-white/55">connected</span></p>
                    <p><span className="text-3xl font-medium text-white">0</span><span className="block text-xs text-white/55">clashes</span></p>
                  </div>
                  <div className="mt-4 flex h-6 gap-1">
                    <span className="w-[46%] bg-white" />
                    <span className="w-[26%] bg-white/45" />
                    <span className="w-[16%] bg-white/25" />
                    <span className="w-[12%] bg-white/12" />
                  </div>
                  <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/45">Last synced 2 min ago</p>
                </div>
                <div className="hs-card hs-late hidden sm:block">
                  <p className="hs-label">Forwarded</p>
                  <p className="mt-4 inline-block rounded bg-white/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white/80">9 events added</p>
                  <p className="mt-3 text-sm font-medium text-white">Fw: U10 fall soccer schedule</p>
                  <p className="mt-3 text-xs leading-relaxed text-white/45">Practice Tue &amp; Thu 5:30 PM<br />Games Sat 9:00 AM</p>
                </div>
                <div className="hs-card hs-late">
                  <p className="hs-label">Ask your AI</p>
                  <p className="mt-4 rounded-md bg-white/[0.06] px-3 py-2 font-mono text-xs text-white/70">book 30 min with Aghil Tuesday</p>
                  <p className="mt-3 text-sm text-white">Booked Tue 9:00 AM. Invite sent.</p>
                  <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">Claude · ChatGPT · Cursor</p>
                </div>
                <div className="hs-card hs-late hidden sm:block">
                  <p className="hs-label">Free hours</p>
                  <div className="mt-4 flex h-28 items-end justify-between gap-2">
                    {[["Mon", 3], ["Tue", 5], ["Wed", 2], ["Thu", 6], ["Fri", 4]].map(([d, h]) => (
                      <div key={d} className="flex flex-1 flex-col items-center gap-1.5">
                        <span className="text-xs text-white/70">{h}h</span>
                        <span
                          className={`w-full rounded-sm ${h === 6 ? "bg-white" : "bg-white/20"}`}
                          style={{ height: `${Number(h) * 12}px` }}
                        />
                        <span className="text-[10px] text-white/45">{d}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <p className="hs-tagline">
                <span className="hs-word" style={{ "--i": 0 } as CSSProperties}>Every </span><span className="hs-word" style={{ "--i": 1 } as CSSProperties}>calendar, </span><span className="hs-word" style={{ "--i": 2 } as CSSProperties}>every </span><span className="hs-word" style={{ "--i": 3 } as CSSProperties}>invite, </span><span className="hs-word" style={{ "--i": 4 } as CSSProperties}>one </span><span className="hs-word" style={{ "--i": 5 } as CSSProperties}>booking </span><span className="hs-word" style={{ "--i": 6 } as CSSProperties}>link. </span>
              </p>
            </div>
          </div>
        </HeroScroll>
        )}

        {/* ================================================================
             PRICING
             ================================================================ */}
        <section id="pricing" className="relative py-24 lg:py-36">
          <div className="container mx-auto px-6 lg:px-10">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <div className="text-sm font-medium text-[#b34409] mb-5">
                {shell("pricing")}
              </div>
              <h2 className="font-serif font-normal text-5xl lg:text-7xl leading-[1.02] tracking-[-0.01em] text-balance">
                <span>{t("pricing.title")}</span>{" "}
                <em className="text-[hsl(var(--brand))]">
                  {t("pricing.accent")}
                </em>
              </h2>
              <p className="text-lg text-muted-foreground mt-6 text-pretty">
                {t("pricing.body")}
              </p>
              <p className="text-sm text-muted-foreground mt-3">
                {t.rich("pricing.selfHost", {
                  link: (chunks) => (
                    <a
                      href={GITHUB_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-foreground/85 underline-offset-4 hover:underline"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </p>
            </div>
            <PublicPricingCards headline={headline.id} />
          </div>
        </section>
      </main>

      <footer className="relative border-t border-foreground/5">
        <div className="container mx-auto px-6 lg:px-10 py-12">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center sm:justify-start sm:text-left">
              <LogoIcon className="w-6 h-6" />
              {/* One text run, so the flex gap doesn't put a space before the comma. */}
              <span>
              <span className="font-semibold tracking-tight">TimeIQ</span>
              <span className="text-sm text-muted-foreground">
                {t.rich("footer.creation", {
                  link: (chunks) => (
                    <a
                      href="https://yoyocode.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-foreground/80 hover:text-foreground underline-offset-4 hover:underline transition-colors"
                    >
                      {chunks}
                    </a>
                  ),
                })}
              </span>
              </span>
              <span className="text-muted-foreground text-sm font-mono tabular-nums">
                · &copy; 2026
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-5 text-sm text-muted-foreground">
              <AppStoreBadge placement="footer" className="h-10 w-auto" />
              <GooglePlayBadge placement="footer" className="h-10 w-auto" />
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors"
              >
                <GitHubIcon className="h-3.5 w-3.5" />
                AGPL-3.0
              </a>
              <Link href="/tools" className="hover:text-foreground transition-colors">
                {shell("freeTools")}
              </Link>
              <Link href="/blog" className="hover:text-foreground transition-colors">
                {shell("blog")}
              </Link>
              <Link href="/mcp" className="hover:text-foreground transition-colors">
                {shell("assistants")}
              </Link>
              <Link href="/privacy" className="hover:text-foreground transition-colors">
                {shell("privacy")}
              </Link>
              <Link href="/terms" className="hover:text-foreground transition-colors">
                {shell("terms")}
              </Link>
              <a
                href="tel:+15615039444"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors font-mono tabular-nums"
              >
                <Phone className="h-3.5 w-3.5" />
                561.503.9444
              </a>
              <LanguagePicker />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
