/* eslint-disable @next/next/no-html-link-for-pages -- full page loads into the Clerk pages are deliberate (see HeaderAuthLinks) */
import { useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import type { Headline } from "@/components/landing/headlines";
import { ClerkHashReturn } from "./clerk-hash-return";
import { bwFonts } from "./fonts";
import "./bw.css";

/** A paid-ad landing page: the ad's own headline, then the three connect buttons. No nav, so the only way on is connecting. */
export function BwAdLanding({ headline }: { headline: Headline }) {
  const t = useTranslations("landing.ad");
  const connect = useTranslations("auth.connect");
  const offer = useTranslations("landing.clock.signup");
  const shell = useTranslations("shell");
  const sub = headline.id === "one-calendar" ? t("oneSub") : t("threeSub");
  const go = (via: string) => `/sign-up?connect=${via}&utm_content=${headline.id}`;

  const buttons = (
    <div className="flex w-full max-w-[420px] flex-col gap-3">
      <a href={go("google")} className="bw-btn bw-btn--free w-full">
        {/* eslint-disable-next-line @next/next/no-img-element -- 2KB mark */}
        <img src="/bw/mark-google.webp" alt="" width={24} height={24} />{connect("google")}
      </a>
      <div className="grid grid-cols-2 gap-3">
        <a href={go("outlook")} className="bw-btn bw-btn--line bw-btn--sm w-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- 2KB mark */}
          <img src="/bw/mark-outlook.webp" alt="" width={22} height={22} />{connect("outlook")}
        </a>
        <a href={go("ics")} className="bw-btn bw-btn--line bw-btn--sm w-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- 2KB mark */}
          <img src="/bw/mark-icloud.webp" alt="" width={22} height={22} />{connect("icloud")}
        </a>
      </div>
      <p className="text-[13px] leading-[18px] text-[var(--bw-muted)]">{connect("readOnly")}</p>
      <p className="bw-label text-[var(--bw-muted)]">{offer("offer")}</p>
    </div>
  );

  return (
    <div className={`bw ${bwFonts} min-h-screen`}>
      <ClerkHashReturn />
      <header className="bw-wrap flex items-center gap-2.5 py-5">
        <LogoIcon className="h-8 w-8" />
        <span className="bw-d text-[22px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
      </header>
      <main className="bw-wrap flex flex-col gap-16 pb-16">
        <section className="relative overflow-clip rounded-[var(--bw-r-tray)] bg-[#f8f8f8]">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative render behind the copy */}
          <img src="/bw/hero-tray.webp" alt="" width={1344} height={756} fetchPriority="low" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto max-w-none lg:block" />
          <div aria-hidden className="absolute inset-0 hidden lg:block" style={{ background: "linear-gradient(90deg,#f8f8f8 0%,#f8f8f8 48%,rgba(248,248,248,0) 100%)" }} />
          <div className="relative flex flex-col gap-6 px-6 py-12 sm:px-12 lg:min-h-[640px] lg:max-w-[680px] lg:justify-center lg:px-16">
            <h1 className="bw-h1">
              <span className="block">{headline.lead}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{headline.accent}</span>
            </h1>
            <p className="bw-sub max-w-[30rem] text-[18px] leading-7">{sub}</p>
            {buttons}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {([["b1Title", "b1Body", "work"], ["b2Title", "b2Body", "free"], ["b3Title", "b3Body", "personal"]] as const).map(([title, body, tone]) => (
            <div key={title} className="bw-tray flex flex-col gap-3 p-7">
              <span aria-hidden className={`bw-b bw-${tone} h-6 w-12 rounded-[8px]`} />
              <h2 className="bw-d text-[22px] font-bold leading-[26px] tracking-[-0.025em]">{t(title)}</h2>
              <p className="text-[16px] leading-[25px] text-[var(--bw-muted)]">{t(body)}</p>
            </div>
          ))}
        </section>

        <section className="bw-tray flex flex-col items-center gap-6 px-6 py-14 text-center">
          <h2 className="bw-h2">{t("closeTitle")}</h2>
          <p className="bw-sub max-w-[34rem] text-[18px] leading-7">{t("closeBody")}</p>
          {buttons}
        </section>

        <footer className="flex gap-5 text-[13px] text-[var(--bw-muted)]">
          <a href="/privacy">{shell("privacy")}</a>
          <a href="/terms">{shell("terms")}</a>
        </footer>
      </main>
    </div>
  );
}
