import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LogoIcon } from "@/components/logo";
import { AD_PAGES, variantForAd, type HeadlineVariant } from "@/components/landing/headlines";
import { AuthFeatureShowcase } from "@/components/auth-feature-showcase";
import { ConnectFirst } from "@/components/auth/connect-first";
import { bwFonts } from "@/components/landing/bw/fonts";
import "@/components/landing/bw/bw.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.signUp.meta");
  return { title: t("title"), description: t("description"), alternates: { canonical: "/sign-up" } };
}

// The side figure: a week of calendar blocks with the one orange free slot landing last.
const WEEK: ["work" | "personal" | "busy" | "free", number, number][][] = [
  [["work", 8, 44], ["busy", 60, 36]],
  [["personal", 20, 40], ["work", 70, 22]],
  [["work", 6, 30], ["free", 44, 30], ["busy", 82, 14]],
  [["busy", 14, 30], ["work", 52, 40]],
  [["work", 10, 26], ["personal", 66, 28]],
];

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  const t = await getTranslations("auth");
  const shell = await getTranslations("shell");
  const landing = await getTranslations("landing");
  // Only same-site paths, so the redirect can't send anyone off TimeIQ.
  const returnTo = typeof query.redirect_url === "string" && query.redirect_url.startsWith("/") && !query.redirect_url.startsWith("//") ? query.redirect_url : undefined;
  const signInHref = typeof query.redirect_url === "string" ? `/sign-in?redirect_url=${encodeURIComponent(query.redirect_url)}` : "/sign-in";
  const found = variantForAd(typeof query.utm_content === "string" ? query.utm_content : null);
  // The funnel ads already promised this page's headline, so they get no extra accent line.
  const variant = found && !AD_PAGES.includes(found) ? (found as Exclude<HeadlineVariant, "one-calendar" | "three-calendars">) : null;
  const email = typeof query.email === "string" ? query.email.slice(0, 254) : undefined;

  return (
    <div className={`bw ${bwFonts} min-h-screen`}>
      <header className="bw-wrap flex items-center justify-between gap-3 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label={t("home")}>
          <LogoIcon className="h-11 w-11" />
          <span className="bw-d text-[22px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
        </Link>
        <Link href={signInHref} className="bw-d px-2 text-[15px] font-semibold">{shell("signIn")}</Link>
      </header>

      <main className="bw-wrap flex flex-col gap-10 pb-16">
        <section className="bw-tray grid items-center gap-10 p-5 sm:p-10 lg:grid-cols-[1fr_440px] lg:gap-14 lg:p-14">
          <div className="flex flex-col gap-5">
            <h1 className="bw-h1">
              <span className="block">{t("connect.title")}</span>
              {/* Each ad keeps its own accent line; untrusted utm text is never shown. */}
              {variant && " "}
              {variant && <span className="block text-[var(--bw-muted)]">{t(`accent.${variant}`)}</span>}
            </h1>
            <p className="bw-sub max-w-[30rem] text-[18px] leading-7">{t("connect.sub")}</p>
            <p className="bw-label flex items-center gap-2 text-[14px]"><span className="bw-check" aria-hidden><svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="#111318" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>{landing("clock.signup.offer")}</p>
            <div className="mt-4 hidden max-w-[520px] gap-2 rounded-[var(--bw-r-card)] bg-white p-4 lg:flex" aria-hidden>
              {WEEK.map((day, d) => (
                <div key={d} className="relative h-44 flex-1 rounded-[12px] bg-[var(--bw-base)]">
                  {day.map(([tone, top, h], i) => (
                    <span key={i} data-drop={tone === "free" ? "last" : ""} style={{ "--i": d + i, top: `${top}%`, height: `${h}%` } as CSSProperties} className={`bw-b bw-${tone} absolute inset-x-1 rounded-[10px]`} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <section aria-label={t("signUp.createAccount")} className="bw-card p-5 sm:p-7">
            <ConnectFirst email={email} connect={typeof query.connect === "string" ? query.connect : undefined} returnTo={returnTo} />
          </section>
        </section>

        <section aria-labelledby="steps" className="flex flex-col gap-4">
          <h2 id="steps" className="bw-d text-[22px] font-bold tracking-[-0.025em]">{t("signUp.stepsTitle")}</h2>
          <ol className="grid gap-4 sm:grid-cols-3">
            {(["connect", "customize", "relax"] as const).map((key, i) => (
              <li key={key} className="bw-tray flex gap-3 p-6">
                <span className="bw-d grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-white text-[15px] font-extrabold shadow-[inset_0_-3px_0_var(--bw-line)]">{i + 1}</span>
                <div>
                  <h3 className="bw-d text-[17px] font-bold">{t(`signUp.steps.${key}.title`)}</h3>
                  <p className="mt-1 text-[15px] leading-6 text-[var(--bw-muted)]">{t(`signUp.steps.${key}.body`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bw-tray p-4 sm:p-6"><AuthFeatureShowcase /></section>

        <footer className="flex flex-wrap justify-between gap-4 text-[13px] text-[var(--bw-muted)]">
          <p>{t("signUp.readOnly")}</p>
          <nav aria-label={t("signUp.navLabel")} className="flex gap-5">
            <Link href="/pricing">{shell("pricing")}</Link>
            <Link href="/privacy">{shell("privacy")}</Link>
            <Link href="/terms">{shell("terms")}</Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
