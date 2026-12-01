import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, Phone } from "lucide-react";
import { LogoIcon, MARK_DOT, MARK_RING } from "@/components/logo";
import { LanguagePicker } from "@/components/language-picker";
import { AppStoreBadge, GooglePlayBadge } from "@/components/app-store-badge";
import { GitHubIcon, GITHUB_URL } from "@/components/github-icon";
import { COMPETITORS } from "@/components/compare/competitors";

const linkCls = "text-white/70 transition-colors hover:text-white";

/** The footer every public page shares: off-black, with the mark's ring and tangerine dot as the art. */
export function SiteFooter() {
  const shell = useTranslations("shell");
  const head = useTranslations("headlines.vibe-scheduling");
  const t = useTranslations("landing");
  return (
    <footer className="site-footer relative isolate z-10 overflow-hidden bg-[#0d0d0e] text-white">
      {/* The logo's ring, oversized and cropped off the right edge, with its full stop glowing. */}
      <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute -right-[7rem] -bottom-[5rem] -z-10 h-[40rem] w-[40rem] lg:-right-[8rem] lg:-bottom-[8rem] lg:h-[56rem] lg:w-[56rem]">
        {/* The notch and the dot sweep round the ring like a second hand, one tick a second. */}
        <g className="footer-mark-tick">
        <path d={MARK_RING} fill="white" fillOpacity="0.045" />
        <defs>
          <radialGradient id="footer-dot-glow">
            <stop offset="0" stopColor="#F2690D" stopOpacity="0.35" />
            <stop offset="1" stopColor="#F2690D" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle {...MARK_DOT} r={MARK_DOT.r * 3} fill="url(#footer-dot-glow)" />
        <circle {...MARK_DOT} fill="#F2690D" />
        </g>
      </svg>

      <div className="container mx-auto px-6 pb-10 pt-20 lg:px-10 lg:pt-28">
        <div className="max-w-3xl">
          <p className="text-[clamp(2.4rem,6vw,4.5rem)] font-semibold leading-[1] tracking-[-0.04em] text-balance">
            {head("lead")} <span className="block text-[#f2690d]">{head("accent")}</span>
          </p>
          <Link
            href="/#start"
            className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-[#e8590c] px-6 text-base font-semibold text-white shadow-[0_14px_34px_-10px_rgb(232_89_12/0.7)] transition hover:bg-[#d14f0a]"
          >
            {shell("cta.button")} <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>

        <div className="mt-20 grid gap-10 border-t border-white/10 pt-12 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <LogoIcon className="h-9 w-9 ring-1 ring-white/15 rounded-[22%]" />
              <span className="text-xl font-semibold tracking-tight">TimeIQ</span>
            </Link>
            <div className="flex flex-wrap gap-3">
              <AppStoreBadge placement="footer" className="h-10 w-auto" />
              <GooglePlayBadge placement="footer" className="h-10 w-auto" />
            </div>
          </div>
          <nav className="flex flex-col gap-3 text-[15px]">
            <Link href="/#pricing" className={linkCls}>{shell("pricing")}</Link>
            <Link href="/tools" className={linkCls}>{shell("freeTools")}</Link>
            <Link href="/blog" className={linkCls}>{shell("blog")}</Link>
            <Link href="/mcp" className={linkCls}>{shell("assistants")}</Link>
            <Link href="/compare" className={linkCls}>{shell("compare")}</Link>
          </nav>
          <nav className="flex flex-col gap-3 text-[15px]" aria-label={shell("compare")}>
            {COMPETITORS.slice(0, 5).map((c) => (
              <Link key={c.slug} href={`/compare/${c.slug}`} className={linkCls}>TimeIQ vs {c.name}</Link>
            ))}
          </nav>
          <div className="flex flex-col gap-3 text-[15px]">
            <Link href="/privacy" className={linkCls}>{shell("privacy")}</Link>
            <Link href="/terms" className={linkCls}>{shell("terms")}</Link>
            <a href="tel:+15615039444" className={`${linkCls} inline-flex items-center gap-2 tabular-nums`}>
              <Phone className="h-3.5 w-3.5" aria-hidden /> 561.503.9444
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-2`}>
              <GitHubIcon className="h-3.5 w-3.5" /> AGPL-3.0
            </a>
            <LanguagePicker className="mt-1 text-white/70 [&_select]:border-white/15 [&_select]:bg-white/5 [&_select]:text-white [&_option]:text-black" />
          </div>
        </div>

        <p className="mt-16 text-sm text-white/55">
          © 2026 TimeIQ
          {t.rich("footer.creation", {
            link: (chunks) => (
              <a href="https://yoyocode.com" target="_blank" rel="noopener noreferrer" className="text-white/80 underline-offset-4 hover:text-white hover:underline">
                {chunks}
              </a>
            ),
          })}
        </p>
      </div>
    </footer>
  );
}
