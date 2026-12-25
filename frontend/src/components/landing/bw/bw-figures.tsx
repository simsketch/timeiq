"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

/* The homepage figures as small toys. Each one renders its finished picture first (SSR, no JS),
 * then plays its own short demo of the real action when tapped or scrolled into view. */

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const now: CSSProperties = { animationDelay: "0ms" };
const drop = (i: number) => ({ "--i": i }) as CSSProperties;

const Check = () => (
  <span className="bw-check" aria-hidden>
    <svg viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="#111318" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </span>
);

/** Timers that die with the component. */
function useTimers() {
  const ids = useRef<number[]>([]);
  useEffect(() => () => ids.current.forEach(clearTimeout), []);
  const clear = useCallback(() => { ids.current.forEach(clearTimeout); ids.current = []; }, []);
  const after = useCallback((ms: number, fn: () => void) => { ids.current.push(window.setTimeout(fn, ms)); }, []);
  return { clear, after };
}

/** Steps revealed at the given times. `step` starts finished, so the server picture is the whole picture.
 * Each play bumps `run`; keying a [data-drop] element on it replays its drop. Reduced motion jumps to the end. */
function useSequence(times: number[]) {
  const done = times.length;
  const [step, setStep] = useState(done);
  const [run, setRun] = useState(0);
  const { clear, after } = useTimers();
  const play = () => {
    clear();
    setRun((r) => r + 1);
    if (reduced()) return setStep(done);
    setStep(0);
    times.forEach((ms, i) => after(ms, () => setStep(i + 1)));
  };
  // shown(n): key + class for an element that appears at step n
  const key = (n: number) => (step >= n ? `on${run}` : "off");
  const hide = (n: number) => (step >= n ? "" : " invisible");
  return { step, run, play, done, key, hide };
}

/** Runs once when the figure scrolls in. A figure already on screen at load stays as it is. */
function useScrollIn(ref: RefObject<HTMLElement | null>, onIn: () => void) {
  const fire = useEffectEvent(onIn);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window) || el.getBoundingClientRect().top < window.innerHeight) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fire(); } }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
}

/* 8:15: the two orange columns are bookable. Tap books, tap again undoes. */
export function BookLanes({ slots, book, booked }: { slots: { left: string; mid: string; label: string }[]; book: string; booked: string }) {
  const [on, setOn] = useState<boolean[]>(slots.map(() => false));
  return (
    <>
      {slots.map((s, i) => (
        <div key={i} data-drop="last" style={drop(i)}>
          <button
            type="button"
            aria-pressed={on[i]}
            aria-label={book.replace("{time}", s.label)}
            onClick={() => setOn((o) => o.map((v, j) => (j === i ? !v : v)))}
            className={`bw-b bw-tap ${on[i] ? "bw-work" : "bw-free"} absolute top-0.5 grid h-[180px] place-items-center rounded-[14px]`}
            style={{ left: s.left, width: "10.45%" }}
          >
            {on[i] && <span className="bw-pop"><Check /></span>}
          </button>
          <span className={`bw-chip absolute top-[196px] -translate-x-1/2 whitespace-nowrap ${on[i] ? "bw-chip--booked" : ""}`} style={{ left: s.mid }}>
            {on[i] && <Check />}{s.label}
          </span>
          <span className="sr-only" aria-live="polite">{on[i] ? booked.replace("{time}", s.label) : ""}</span>
        </div>
      ))}
    </>
  );
}

/* 10:30: CC lands, TimeIQ types, the reply offers two times; pick one and the invite goes out. */
export function CcThread({ label, ask, replyLead, slots, logo, sent, replay }: { label: string; ask: string; replyLead: string; slots: string[]; logo: ReactNode; sent: string; replay: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seq = useSequence([150, 550, 1350]);
  const [pick, setPick] = useState<number | null>(null);
  const play = () => { setPick(null); seq.play(); };
  useScrollIn(ref, play);
  return (
    <div ref={ref} className="bw-card flex w-full max-w-[500px] flex-col gap-5 p-6">
      <div className="flex flex-col gap-2.5">
        <p className="bw-d text-[17px] font-bold">{label}</p>
        <p className="flex items-center gap-2 text-[14px] text-[var(--bw-muted)]">
          CC:
          <button type="button" aria-label={replay} onClick={play} key={seq.key(1)} data-drop style={seq.run ? now : drop(0)} className={`bw-d bw-tap rounded-[9px] bg-[var(--bw-ink)] px-2.5 pb-1.5 pt-1 text-[14px] font-semibold text-white shadow-[inset_0_-2px_0_#000]${seq.hide(1)}`}>agent@timeiq.app</button>
        </p>
      </div>
      <p className="text-[16px] leading-6">{ask}</p>
      <div className="relative">
        {seq.step === 2 && (
          <span className="bw-dots bw-pop absolute left-0 top-0 flex items-center gap-2.5 rounded-[18px] bg-[var(--bw-base)] px-4 py-3" aria-hidden>
            {logo}<i /><i /><i />
          </span>
        )}
        <div key={seq.key(3)} data-drop style={seq.run ? now : drop(2)} className={`flex flex-col gap-3.5 rounded-[18px] bg-[var(--bw-base)] p-4${seq.hide(3)}`}>
          <p className="bw-d flex items-center gap-2.5 text-[15px] font-semibold" aria-live="polite">
            {logo}{pick === null ? replyLead : <><Check />{sent}</>}
          </p>
          <div className="flex gap-2.5">
            {slots.map((s, i) => (
              <button
                key={s}
                type="button"
                aria-pressed={pick === i}
                onClick={() => setPick((p) => (p === i ? null : i))}
                data-drop="last"
                style={drop(i)}
                className={`bw-b bw-tap ${pick === i ? "bw-work" : "bw-free"} bw-d flex flex-1 items-center justify-center gap-2 px-4 pb-4 pt-3 text-center text-[16px] font-bold ${pick !== null && pick !== i ? "opacity-30" : ""}`}
              >
                {pick === i && <Check />}{s}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 12:30: pick an assistant, the request types itself out, and the booking comes back. */
export function AskAi({ apps, prompt, booked, slot }: { apps: { name: string; mark: ReactNode }[]; prompt: string; booked: string; slot: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [app, setApp] = useState<number | null>(null);
  const [typed, setTyped] = useState<number | null>(null); // null: the whole prompt
  const [cardRun, setCardRun] = useState<number | null>(0); // null: card not back yet
  const runs = useRef(0);
  const { clear, after } = useTimers();
  const play = (i: number) => {
    clear();
    setApp(i);
    const run = ++runs.current;
    if (reduced()) { setTyped(null); setCardRun(run); return; }
    setTyped(0);
    setCardRun(null);
    const chars = [...prompt];
    const tick = Math.min(30, 650 / chars.length);
    chars.forEach((_, n) => after(120 + n * tick, () => setTyped(n + 1)));
    after(120 + chars.length * tick + 220, () => { setTyped(null); setCardRun(run); });
  };
  useScrollIn(ref, () => play(0));
  return (
    <div ref={ref} className="bw-card flex w-full max-w-[440px] flex-col gap-3.5 p-5">
      <div className="flex gap-2">
        {apps.map((a, i) => (
          <button key={a.name} type="button" aria-pressed={app === i} onClick={() => play(i)} className="bw-chip bw-tap">{a.mark}{a.name}</button>
        ))}
      </div>
      <p data-drop style={drop(0)} className="relative rounded-[14px] bg-[var(--bw-ink)] px-4 pb-3.5 pt-3 text-[15px] leading-5 text-white shadow-[inset_0_-3px_0_#000]">
        {typed === null ? prompt : (
          <>
            <span className="invisible">{prompt}</span>
            <span className="absolute inset-x-4 top-3" aria-hidden>{[...prompt].slice(0, typed).join("")}<span className="bw-caret" /></span>
            <span className="sr-only">{prompt}</span>
          </>
        )}
      </p>
      <div key={cardRun ?? "off"} data-drop style={cardRun ? now : drop(3)} className={`flex items-center justify-between gap-3 rounded-[14px] bg-[var(--bw-base)] px-4 py-3${cardRun === null ? " invisible" : ""}`}>
        <span className="text-[15px] leading-5" aria-live="polite">{booked}</span>
        <span data-drop="last" style={drop(4)} className="bw-b bw-work bw-d shrink-0 rounded-[10px] px-2.5 pb-2 pt-1.5 text-[13px] font-bold">{slot}</span>
      </div>
    </div>
  );
}

/* 3:00: the picture a guest gets. Tap an orange time and it's booked. */
export function PictureGrid({ label, tap, booked, days }: { label: string; tap: string; booked: string; days: { name: string; cells: { tone: "busy" | "free" | "open"; slot?: string }[] }[] }) {
  const [pick, setPick] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const { after } = useTimers();
  const first = days.flatMap((d) => d.cells).find((c) => c.tone === "free")?.slot ?? null;
  // A guest books the first free time once the grid has landed.
  useScrollIn(ref, () => after(reduced() ? 0 : 1300, () => setPick((p) => p ?? first)));
  return (
    <div ref={ref} className="bw-card flex w-full max-w-[420px] flex-col gap-4 p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="bw-d text-[17px] font-bold" aria-live="polite">{pick ? booked.replace("{time}", pick) : label}</p>
        <span aria-hidden className="text-[13px] text-[var(--bw-muted)]">{tap}</span>
      </div>
      <div className="flex gap-2" role="group" aria-label={tap}>
        {days.map((col, d) => (
          <div key={d} className="flex flex-1 flex-col gap-1.5">
            <span className="bw-d text-center text-[13px] font-semibold text-[var(--bw-muted)]">{col.name}</span>
            {col.cells.map((cell, i) => {
              if (cell.tone === "open") return <span key={i} className="h-[30px] rounded-[9px] bg-[var(--bw-base)]" />;
              if (cell.tone === "busy") return <span key={i} data-drop="" style={drop(d)} className="bw-b bw-busy h-[30px] rounded-[9px]" />;
              const on = pick === cell.slot;
              return (
                <button key={i} type="button" aria-pressed={on} aria-label={cell.slot} onClick={() => setPick(on ? null : cell.slot!)} data-drop="last" style={drop(d)} className={`bw-b bw-tap ${on ? "bw-work" : "bw-free"} grid h-[30px] place-items-center rounded-[9px]`}>
                  {on && <span className="bw-pop"><Check /></span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

type Ev = { top: number; name: string; tone: "work" | "personal" };

/* 5:30: forward the schedule and the practices and games land on the week. */
export function ForwardSchedule({ copy, subject, added, forward, days, week }: { copy: ReactNode; subject: string; added: string; forward: string; days: string[]; week: Ev[][] }) {
  // Soccer blocks in day order: each drops at its own step, then the "added" chip.
  const order = week.flatMap((evs, d) => evs.filter((e) => e.tone === "personal").map((e) => `${d}-${e.top}`));
  const seq = useSequence([...order.map((_, i) => 380 + i * 170), 380 + order.length * 170 + 120]);
  const last = order.length + 1;
  const tray = useRef<HTMLDivElement>(null);
  useScrollIn(tray, seq.play);
  return (
    <>
      <div className="flex flex-col gap-5">
        {copy}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-label={`${forward}: ${subject}`} onClick={seq.play} key={`fw${seq.run}`} className={`bw-chip bw-tap font-semibold ${seq.run ? "bw-send" : ""}`}>{subject}</button>
          <span key={seq.key(last)} className={`bw-chip bw-personal ${seq.run ? "bw-pop" : ""}${seq.hide(last)}`} style={{ background: "var(--bw-personal)", boxShadow: "inset 0 -3px 0 var(--bw-personal-edge)" }}>{added}</span>
          <span className="sr-only" aria-live="polite">{seq.run && seq.step >= last ? added : ""}</span>
        </div>
      </div>
      <div ref={tray} className="bw-tray flex flex-col gap-2.5 p-4 sm:p-5" data-reveal>
        <div className="flex gap-1.5">
          {days.map((name, d) => <span key={d} className={`${d > 3 ? "max-sm:hidden " : ""}bw-d flex-1 text-center text-[13px] font-bold text-[var(--bw-muted)]`}>{name}</span>)}
        </div>
        <div className="flex gap-1.5">
          {week.map((events, d) => (
            <div key={d} className={`${d > 3 ? "max-sm:hidden " : ""}relative h-[250px] min-w-0 flex-1 rounded-[14px] bg-white`}>
              {events.map((e) => {
                const n = order.indexOf(`${d}-${e.top}`) + 1; // 0 for work blocks: always shown
                return (
                  <span key={`${e.name}${e.top}${n ? seq.key(n) : ""}`} data-drop={e.tone === "personal" ? "last" : ""} style={{ ...(n && seq.run ? now : drop(d)), top: e.top }} className={`bw-b bw-${e.tone} absolute inset-x-1 hyphens-auto px-2 pb-3 pt-2 [overflow-wrap:anywhere]${n ? seq.hide(n) : ""}`}>{e.name}</span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

/* 8:00: the evening block is a switch. Off lets a meeting land at dinner; on bumps it back out. */
export function EveningSwitch({ evening, meeting }: { evening: string; meeting: string }) {
  const [on, setOn] = useState(true);
  const ref = useRef<HTMLButtonElement>(null);
  const { after } = useTimers();
  // A meeting tries to land at dinner, then gets bumped back out.
  useScrollIn(ref, () => { if (reduced()) return; after(1100, () => setOn(false)); after(2500, () => setOn(true)); });
  return (
    <button ref={ref} type="button" role="switch" aria-checked={on} aria-label={evening} onClick={() => setOn(!on)} data-drop="last" style={{ ...drop(3), left: "67.5%" }} className="bw-tap absolute inset-y-1 right-1 rounded-[11px]">
      <span className={`bw-swap bw-b bw-personal bw-d absolute inset-0 flex items-center rounded-[11px] px-3 text-left text-[13px] font-bold ${on ? "" : "bw-swap--out"}`}>{evening}</span>
      <span className={`bw-swap bw-b bw-work bw-d absolute inset-0 flex items-center rounded-[11px] px-3 text-left text-[13px] font-bold ${on ? "bw-swap--bumped" : ""}`} aria-hidden>{meeting}</span>
    </button>
  );
}

/* 11:45: bookings arrive overnight, one notification after another. */
export function NightBookings({ label, cards, replay }: { label: string; cards: { initial: string; title: string; slot: string }[]; replay: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const seq = useSequence(cards.map((_, i) => 150 + i * 600));
  useScrollIn(ref, seq.play);
  const top = cards.length - 1;
  return (
    <button ref={ref} type="button" aria-label={replay} onClick={seq.play} className="bw-tap relative mt-auto block w-full text-left">
      {cards.map((c, i) => {
        // Before any play only the last card shows: the resting picture. While playing, earlier cards sink behind newer ones.
        const shown = seq.run ? i < seq.step : i === top;
        const depth = seq.run ? seq.step - 1 - i : 0;
        return (
          <span
            key={`${i}${seq.key(i + 1)}`}
            data-drop
            style={{ ...(seq.run ? now : drop(2)), "--depth": Math.max(depth, 0), zIndex: 10 - depth } as CSSProperties}
            className={`bw-b bw-work bw-stack ${i === top ? "relative" : "absolute inset-x-0 bottom-0"} flex items-center gap-3.5 rounded-[var(--bw-r-card)] p-4 shadow-[inset_0_-5px_0_var(--bw-work-edge)]${shown ? "" : " invisible"}`}
          >
            <span className="bw-d grid h-10 w-10 place-items-center rounded-xl bg-white text-[16px] font-extrabold shadow-[inset_0_-3px_0_var(--bw-line)]">{c.initial}</span>
            {/* anywhere: one long word (nl "Kennismakingsgesprek") wraps instead of widening the card past a phone screen. */}
            <span className="flex flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
              <span className="bw-d text-[13px] font-semibold opacity-70">{label}</span>
              <span className="bw-d text-[16px] font-bold">{c.title}</span>
            </span>
            <span className="bw-d text-[15px] font-bold">{c.slot}</span>
          </span>
        );
      })}
      <span className="sr-only" aria-live="polite">{seq.run && seq.step > 0 ? `${label}: ${cards[seq.step - 1].title}, ${cards[seq.step - 1].slot}` : ""}</span>
    </button>
  );
}
