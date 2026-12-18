import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogoIcon, MARK_DOT, MARK_RING } from "@/components/logo";
import { LanguagePicker } from "@/components/language-picker";
import { GITHUB_URL } from "@/components/github-icon";
import { COMPETITORS } from "@/components/compare/competitors";

const link = "text-[14px] text-[var(--bw-muted)] transition-colors hover:text-[var(--bw-ink)]";

/** Block week footer: light, four columns. The self-host line lives here, off the pricing cards. */
export function BwFooter() {
  const shell = useTranslations("shell");
  const t = useTranslations("landing");
  return (
    <div className="relative isolate overflow-hidden border-t border-[var(--bw-line)]">
    {/* The logo's ring, oversized and cropped off the corner; its notch and dot tick round like a second hand. */}
    <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute -right-[5rem] -bottom-[3rem] -z-10 h-[18rem] w-[18rem] lg:right-[2rem] lg:top-1/2 lg:bottom-auto lg:h-[21rem] lg:w-[21rem] lg:-translate-y-1/2">
      <g className="footer-mark-tick">
        <path d={MARK_RING} fill="#111318" fillOpacity="0.05" />
        <circle {...MARK_DOT} fill="#F2690D" />
      </g>
    </svg>
    <footer className="bw-wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
      <div className="flex flex-col gap-3.5">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoIcon className="h-10 w-10" />
          <span className="bw-d text-[20px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
        </Link>
        <p className="text-[14px] leading-5 text-[var(--bw-muted)]">
          © 2026 TimeIQ
          {t.rich("footer.creation", { link: (ch) => <a href="https://yoyocode.com" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{ch}</a> })}
          <br />
          <a href="tel:+15615039444" className="tabular-nums">561.503.9444</a> · AGPL-3.0
        </p>
        <p className="text-[14px] leading-5 text-[var(--bw-muted)]">
          {t.rich("pricing.selfHost", { link: (ch) => <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="text-[var(--bw-ink)] underline-offset-4 hover:underline">{ch}</a> })}
        </p>
      </div>
      <nav className="flex flex-col gap-2.5" aria-label="TimeIQ">
        <span className="bw-d text-[14px] font-bold">TimeIQ</span>
        <Link href="/pricing" className={link}>{shell("pricing")}</Link>
        <Link href="/tools" className={link}>{shell("freeTools")}</Link>
        <Link href="/blog" className={link}>{shell("blog")}</Link>
        <Link href="/mcp" className={link}>{shell("assistants")}</Link>
      </nav>
      <nav className="flex flex-col gap-2.5" aria-label={shell("compare")}>
        <Link href="/compare" className="bw-d text-[14px] font-bold">{shell("compare")}</Link>
        {COMPETITORS.slice(0, 5).map((c) => <Link key={c.slug} href={`/compare/${c.slug}`} className={link}>TimeIQ vs {c.name}</Link>)}
      </nav>
      <div className="flex flex-col gap-2.5">
        <Link href="/privacy" className={link}>{shell("privacy")}</Link>
        <Link href="/terms" className={link}>{shell("terms")}</Link>
        <LanguagePicker className="mt-1 text-[14px] text-[var(--bw-muted)]" />
      </div>
    </footer>
    </div>
  );
}
