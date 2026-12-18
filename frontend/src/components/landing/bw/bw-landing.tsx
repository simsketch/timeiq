/* eslint-disable @next/next/no-html-link-for-pages -- full page loads into the Clerk pages are deliberate (see HeaderAuthLinks) */
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import { PublicPricingCards } from "@/components/billing/pricing-card";
import { HeaderAuthLinks } from "@/components/landing/header-auth-links";
import type { Headline } from "@/components/landing/headlines";
import { BwFooter } from "./bw-footer";
import { BwMotion } from "./bw-motion";
import { ClerkHashReturn } from "./clerk-hash-return";
import { bwFonts } from "./fonts";
import "./bw.css";

// Sample week shown in the figures: Mon Nov 2 to Sun Nov 8, 2026, read in UTC so every visitor sees the same days.
const MON = Date.UTC(2026, 10, 2);
const at = (day: number, h = 0, m = 0) => new Date(MON + day * 864e5 + (h * 60 + m) * 6e4);

function useFmt() {
  const locale = useLocale();
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...o });
  const wd = f({ weekday: "short" });
  const tm = f({ hour: "numeric", minute: "2-digit" });
  const hr = f({ hour: "numeric" });
  const wdn = f({ weekday: "short", day: "numeric" });
  return {
    day: (d: number) => wd.format(at(d)),
    dayNum: (d: number) => wdn.format(at(d)),
    slot: (d: number, h: number, m = 0) => `${wd.format(at(d))} ${tm.format(at(d, h, m))}`,
    hour: (h: number) => hr.format(at(0, h)),
  };
}

/** Two-tone heading: the first sentence in ink, the rest muted (or orange). */
function Split({ text, accent = "muted" }: { text: string; accent?: "muted" | "free" }) {
  const m = text.match(/^(.+?[.。!?！？])\s*(\S.*)$/);
  if (!m) return <>{text}</>;
  return (
    <>
      <span className="block">{m[1]}</span>{" "}
      <span className="block" style={{ color: accent === "free" ? "var(--bw-free)" : "var(--bw-muted)" }}>{m[2]}</span>
    </>
  );
}

function Time({ h, m = 0, dark = false }: { h: number; m?: number; dark?: boolean }) {
  // The flip clock became a time block: "6:00" with a small "AM".
  const locale = useLocale();
  const parts = new Intl.DateTimeFormat(locale, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).formatToParts(at(0, h, m));
  const period = parts.find((p) => p.type === "dayPeriod")?.value;
  const clock = parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim();
  return (
    <span className={`bw-time ${dark ? "bw-time--dark" : ""}`}>
      <b>{clock}</b>
      {period && <small>{period}</small>}
    </span>
  );
}

const Check = () => (
  <span className="bw-check" aria-hidden>
    <svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="#111318" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);

const Mark = ({ src }: { src: string }) => (
  // eslint-disable-next-line @next/next/no-img-element -- 2KB marks, sized in CSS
  <img src={`/bw/mark-${src}.webp`} alt="" width={26} height={26} />
);

const drop = (i: number): CSSProperties => ({ "--i": i }) as CSSProperties;

function Copy({ time, title, body, accent, children, dark = false, small = false }: { time: [number, number]; title: string; body: string; accent?: "muted" | "free"; children?: ReactNode; dark?: boolean; small?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <Time h={time[0]} m={time[1]} dark={dark} />
      <h2 className={small ? "bw-h3" : "bw-h2"}><Split text={title} accent={accent} /></h2>
      <p className="bw-sub max-w-[26rem]" style={dark ? { color: "#9ca3af" } : undefined}>{body}</p>
      {children}
    </div>
  );
}

export function BwLanding({ headline }: { headline: Headline }) {
  const t = useTranslations("landing");
  const c = useTranslations("landing.clock");
  const ev = useTranslations("landing.demo.events");
  const shell = useTranslations("shell");
  const fmt = useFmt();

  const strips = [
    { name: c("b1.work"), provider: "Google", mark: "google", blocks: [[4, 80, "work"], [172, 84, "work"], [284, 80, "work"], [452, 80, "work"]] },
    { name: c("b1.personal"), provider: "iCloud", mark: "icloud", blocks: [[176, 76, "personal"], [456, 76, "personal"]] },
    { name: c("b1.clients"), provider: "Outlook", mark: "outlook", blocks: [[4, 84, "busy"], [296, 64, "busy"]] },
  ] as const;

  const week: { top: number; name: string; tone: "work" | "personal" }[][] = [
    [{ top: 50, name: ev("w1"), tone: "work" }],
    [{ top: 110, name: ev("w2"), tone: "work" }, { top: 196, name: ev("soc1"), tone: "personal" }],
    [{ top: 30, name: ev("w3"), tone: "work" }, { top: 196, name: ev("soc2"), tone: "personal" }],
    [{ top: 130, name: ev("w4"), tone: "work" }],
    [],
    [{ top: 30, name: ev("soc3"), tone: "personal" }],
    [],
  ];

  const picture: ("busy" | "free" | "open")[][] = [
    ["busy", "free", "open"], ["busy", "open", "free"], ["busy", "open", "open"], ["free", "open", "open"], ["busy", "free", "open"],
  ];

  return (
    <div className={`bw ${bwFonts} min-h-screen overflow-x-clip`}>
      <BwMotion />
      <ClerkHashReturn />

      <header className="bw-wrap flex items-center justify-between gap-3 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoIcon className="h-8 w-8" />
          <span className="bw-d text-[22px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-6">
          <Link href="/compare" className="bw-d hidden text-[15px] font-semibold md:inline">{shell("compare")}</Link>
          <a href="#pricing" className="bw-d hidden text-[15px] font-semibold md:inline">{shell("pricing")}</a>
          <HeaderAuthLinks variant="bw" />
        </nav>
      </header>

      <main className="bw-wrap flex flex-col gap-24 pb-24 lg:gap-32">
        {/* 6:00 AM: the hero. Text first so it's the LCP; the clay tray sits behind it on the right. */}
        <section className="relative overflow-clip rounded-[var(--bw-r-tray)] bg-[#f8f8f8]">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative render behind the copy */}
          <img src="/bw/hero-tray.webp" alt="" width={1344} height={756} fetchPriority="low" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto max-w-none lg:block" />
          <div aria-hidden className="absolute inset-0 hidden lg:block" style={{ background: "linear-gradient(90deg,#f8f8f8 0%,#f8f8f8 45%,rgba(248,248,248,0) 100%)" }} />
          <div className="relative flex flex-col gap-7 px-6 py-12 sm:px-12 lg:min-h-[720px] lg:max-w-[700px] lg:justify-center lg:px-16">
            <Time h={6} />
            <h1 className="bw-h1">
              <span className="block">{headline.lead}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{headline.accent}</span>
            </h1>
            <div className="flex flex-col gap-3">
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[18px] leading-7">
                {t.rich("bw.connectOnce", {
                  google: (ch) => <span className="bw-chip"><Mark src="google" />{ch}</span>,
                  outlook: (ch) => <span className="bw-chip"><Mark src="outlook" />{ch}</span>,
                  icloud: (ch) => <span className="bw-chip"><Mark src="icloud" />{ch}</span>,
                })}
              </p>
              <p className="bw-sub max-w-[440px] text-[18px] leading-7">{t("bw.sub")}</p>
            </div>
            <div className="flex flex-col items-start gap-4">
              <a href="/sign-up" className="bw-btn bw-btn--free">{t("bw.connectCalendars")}</a>
              <ul className="flex flex-wrap gap-x-5 gap-y-2">
                {(["free7", "noCard", "readOnly"] as const).map((k) => (
                  <li key={k} className="bw-label flex items-center gap-2 text-[14px]"><Check />{t(`bw.${k}`)}</li>
                ))}
              </ul>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- phone crop of the same render, below the copy */}
          <img src="/bw/hero-tray-square.webp" alt="" width={640} height={604} loading="lazy" className="mx-auto block w-full max-w-[420px] lg:hidden" />
        </section>

        {/* 8:15 AM: three calendars, two orange gaps free in all of them */}
        <section className="grid items-center gap-10 lg:grid-cols-[360px_1fr] lg:gap-16">
          <Copy time={[8, 15]} title={c("b1.title")} body={c("b1.body")} />
          <div className="bw-tray overflow-x-auto p-5 sm:p-7" data-reveal>
            <div className="flex min-w-[700px] gap-3">
              <div className="flex w-[136px] shrink-0 flex-col gap-2 pt-7">
                {strips.map((s) => (
                  <div key={s.name} className="bw-d flex h-14 items-center gap-2 text-[14px] font-bold leading-[18px]">
                    <Mark src={s.mark} />
                    <span>{s.name} <span className="font-medium text-[var(--bw-muted)]">{s.provider}</span></span>
                  </div>
                ))}
              </div>
              <div className="flex-1">
                <div className="bw-d flex pb-2 text-[14px] font-bold text-[var(--bw-muted)]"><span className="w-1/2">{fmt.day(1)}</span><span className="w-1/2">{fmt.day(2)}</span></div>
                <div className="relative h-[236px] w-[536px]">
                  {strips.map((s, row) => (
                    <div key={s.name} className="absolute left-0 h-14 w-[536px] rounded-[14px] bg-white" style={{ top: row * 64 }} />
                  ))}
                  <div className="absolute left-[267px] top-[-6px] h-[196px] w-0.5 rounded bg-[var(--bw-line)]" />
                  {strips.flatMap((s, row) => s.blocks.map(([left, width, tone], i) => (
                    <div key={`${row}-${i}`} data-drop className={`bw-b bw-${tone} absolute h-12`} style={{ ...drop(row * 2 + i), top: row * 64 + 4, left, width }} />
                  )))}
                  {[[102, fmt.slot(1, 10)], [382, fmt.slot(2, 14, 30)]].map(([left, label], i) => (
                    <div key={i} data-drop="last" style={drop(i)}>
                      <div className="bw-b bw-free absolute top-0.5 h-[180px] w-14 rounded-[14px]" style={{ left: left as number }} />
                      <span className="bw-chip absolute top-[196px]" style={{ left: (left as number) - 30 }}>{label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10:30 AM: cc the assistant on a thread */}
        <section className="grid items-center gap-10 lg:grid-cols-[1fr_380px] lg:gap-16">
          <div className="bw-tray order-2 flex min-h-[420px] items-center justify-center p-5 sm:p-10 lg:order-1" data-reveal>
            <div className="bw-card flex w-full max-w-[500px] flex-col gap-5 p-6">
              <div className="flex flex-col gap-2.5">
                <p className="bw-d text-[17px] font-bold">{c("b2.label")}</p>
                <p className="flex items-center gap-2 text-[14px] text-[var(--bw-muted)]">
                  CC:
                  <span data-drop style={drop(0)} className="bw-d rounded-[9px] bg-[var(--bw-ink)] px-2.5 pb-1.5 pt-1 text-[14px] font-semibold text-white shadow-[inset_0_-2px_0_#000]">agent@timeiq.app</span>
                </p>
              </div>
              <p className="text-[16px] leading-6">{c("b2.ask")}</p>
              <div data-drop style={drop(2)} className="flex flex-col gap-3.5 rounded-[18px] bg-[var(--bw-base)] p-4">
                <p className="bw-d flex items-center gap-2.5 text-[15px] font-semibold"><LogoIcon className="h-[26px] w-[26px]" />{c("b2.replyLead")}</p>
                <div className="flex gap-2.5">
                  {[fmt.slot(1, 10), fmt.slot(2, 14, 30)].map((s, i) => (
                    <span key={s} data-drop="last" style={drop(i)} className="bw-b bw-free bw-d flex-1 px-4 pb-4 pt-3 text-center text-[16px] font-bold">{s}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="order-1 lg:order-2"><Copy time={[10, 30]} title={c("b2.title")} body={c("b2.body")} /></div>
        </section>

        {/* 12:30 PM + 3:00 PM: ask an AI, send a picture */}
        <section className="grid gap-12 lg:grid-cols-2 lg:gap-6">
          <div className="flex flex-col gap-7">
            <div className="bw-tray flex min-h-[360px] items-center justify-center p-5" data-reveal>
              <div className="bw-card flex w-full max-w-[440px] flex-col gap-3.5 p-5">
                <div className="flex gap-2">
                  <span className="bw-chip"><Mark src="claude" />Claude</span>
                  <span className="bw-chip"><Mark src="chatgpt" />ChatGPT</span>
                </div>
                <p data-drop style={drop(0)} className="rounded-[14px] bg-[var(--bw-ink)] px-4 pb-3.5 pt-3 text-[15px] leading-5 text-white shadow-[inset_0_-3px_0_#000]">{c("b3.prompt")}</p>
                <div data-drop style={drop(3)} className="flex items-center justify-between gap-3 rounded-[14px] bg-[var(--bw-base)] px-4 py-3">
                  <span className="text-[15px] leading-5">{c("b3.booked")}</span>
                  <span data-drop="last" style={drop(4)} className="bw-b bw-work bw-d shrink-0 rounded-[10px] px-2.5 pb-2 pt-1.5 text-[13px] font-bold">{fmt.slot(1, 9)}</span>
                </div>
              </div>
            </div>
            <Copy time={[12, 30]} title={c("b3.title")} body={c("b3.body")} small />
          </div>
          <div className="flex flex-col gap-7">
            <div className="bw-tray flex min-h-[360px] items-center justify-center p-5" data-reveal>
              <div className="bw-card flex w-full max-w-[420px] flex-col gap-4 p-5">
                <p className="bw-d text-[17px] font-bold">{c("b4.label")}</p>
                <div className="flex gap-2">
                  {picture.map((col, d) => (
                    <div key={d} className="flex flex-1 flex-col gap-1.5">
                      <span className="bw-d text-center text-[13px] font-semibold text-[var(--bw-muted)]">{fmt.day(d)}</span>
                      {col.map((cell, i) => cell === "open"
                        ? <span key={i} className="h-[30px] rounded-[9px] bg-[var(--bw-base)]" />
                        : <span key={i} data-drop={cell === "free" ? "last" : ""} style={drop(d)} className={`bw-b bw-${cell} h-[30px] rounded-[9px]`} />)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <Copy time={[15, 0]} title={c("b4.title")} body={c("b4.body")} small />
          </div>
        </section>

        {/* 5:30 PM: a forwarded schedule lands on the week */}
        <section className="grid items-center gap-10 lg:grid-cols-[420px_1fr] lg:gap-16">
          <Copy time={[17, 30]} title={c("b5.title")} body={c("b5.body")} accent="free">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bw-chip font-semibold">{c("b5.subject")}</span>
              <span className="bw-chip bw-personal" style={{ background: "var(--bw-personal)", boxShadow: "inset 0 -3px 0 var(--bw-personal-edge)" }}>{c("b5.added")}</span>
            </div>
          </Copy>
          <div className="bw-tray flex flex-col gap-2.5 overflow-x-auto p-5" data-reveal>
            <div className="flex min-w-[560px] gap-1.5">
              {week.map((_, d) => <span key={d} className="bw-d flex-1 text-center text-[13px] font-bold text-[var(--bw-muted)]">{fmt.dayNum(d)}</span>)}
            </div>
            <div className="flex min-w-[560px] gap-1.5">
              {week.map((events, d) => (
                <div key={d} className="relative h-[250px] flex-1 rounded-[14px] bg-white">
                  {events.map((e) => (
                    <span key={e.name + e.top} data-drop={e.tone === "personal" ? "last" : ""} style={{ ...drop(d), top: e.top }} className={`bw-b bw-${e.tone} absolute inset-x-1 px-2 pb-3 pt-2`}>{e.name}</span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 8:00 PM + 11:45 PM: evenings protected, bookings arrive overnight */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="bw-tray flex flex-col gap-5 p-7 sm:p-9" data-reveal>
            <Copy time={[20, 0]} title={c("b6.title")} body={c("b6.body")} accent="free" small />
            <div className="bw-card flex flex-col gap-3 p-5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="bw-d text-[15px] font-bold">{c("b6.label")}</span>
                <span className="text-[14px] leading-[18px] text-[var(--bw-muted)]">{c("b6.card")}</span>
              </div>
              <div className="relative h-14 rounded-[14px] bg-[var(--bw-base)]">
                {[[17, 15], [33.5, 15], [50, 16]].map(([l, w], i) => (
                  <span key={i} data-drop style={{ ...drop(i), left: `${l}%`, width: `${w}%` }} className="bw-b bw-work absolute inset-y-1 rounded-[11px]" />
                ))}
                <span data-drop="last" style={{ ...drop(3), left: "67.5%" }} className="bw-b bw-personal bw-d absolute inset-y-1 right-1 flex items-center rounded-[11px] px-3 text-[13px] font-bold">{c("b6.evening")}</span>
              </div>
              <div className="bw-d relative h-4 text-[12px] font-semibold text-[var(--bw-muted)]">
                {[[0, 6], [33.3, 12], [66.7, 18]].map(([l, h]) => <span key={h} className="absolute" style={{ left: `${l}%` }}>{fmt.hour(h)}</span>)}
              </div>
              <span className="bw-b bw-busy bw-d self-start rounded-[10px] px-3 pb-2.5 pt-1.5 text-[13px]">{c("b6.buffer")}</span>
            </div>
          </div>
          <div className="flex flex-col gap-5 rounded-[var(--bw-r-tray)] bg-[var(--bw-ink)] p-7 text-white sm:p-9" data-reveal>
            <Copy time={[23, 45]} title={c("b7.title")} body={c("b7.body")} small dark />
            <div data-drop style={drop(2)} className="bw-b bw-work mt-auto flex items-center gap-3.5 rounded-[var(--bw-r-card)] p-4 shadow-[inset_0_-5px_0_var(--bw-work-edge)]">
              <span className="bw-d grid h-10 w-10 place-items-center rounded-xl bg-white text-[16px] font-extrabold shadow-[inset_0_-3px_0_var(--bw-line)]">A</span>
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="bw-d text-[13px] font-semibold opacity-70">{c("b7.label")}</span>
                <span className="bw-d text-[16px] font-bold">{c("b7.card")} · Aghil</span>
              </span>
              <span className="bw-d text-[15px] font-bold">{fmt.slot(1, 9)}</span>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="bw-tray flex scroll-mt-6 flex-col items-center gap-12 px-5 py-14 sm:px-10 lg:py-20">
          <div className="flex max-w-[720px] flex-col items-center gap-5 text-center">
            <h2 className="bw-d text-[clamp(41px,5vw,64px)] font-extrabold leading-[0.97] tracking-[-0.055em]">
              <span className="block">{t("pricing.title")}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{t("pricing.accent")}</span>
            </h2>
            <p className="bw-sub max-w-[600px] text-[18px] leading-7">{t("pricing.body")}</p>
          </div>
          <div className="w-full max-w-[920px]"><PublicPricingCards headline={headline.id} variant="bw" /></div>
        </section>

        {/* Close */}
        <section className="relative flex min-h-[420px] items-center overflow-clip rounded-[var(--bw-r-tray)] bg-[#f8f8f8] px-6 py-14 sm:px-12 lg:min-h-[480px] lg:px-16">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative render */}
          <img src="/bw/close-tray.webp" alt="" width={1344} height={756} loading="lazy" className="pointer-events-none absolute -right-10 -top-5 hidden h-[518px] w-auto max-w-none md:block" />
          <div aria-hidden className="absolute inset-y-0 left-0 hidden w-[560px] md:block" style={{ background: "linear-gradient(90deg,#f8f8f8 0%,#f8f8f8 55%,rgba(248,248,248,0) 100%)" }} />
          <div className="relative flex max-w-[600px] flex-col gap-7">
            <h2 className="bw-d text-[clamp(44px,5vw,64px)] font-extrabold leading-[0.97] tracking-[-0.055em]">
              <span className="block">{t("bw.close1")}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{t("bw.close2")}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{t("bw.close3")}</span>
            </h2>
            <a href="/sign-up" className="bw-btn bw-btn--free self-start">{t("bw.closeCta")}</a>
          </div>
        </section>
      </main>

      <BwFooter />
    </div>
  );
}
