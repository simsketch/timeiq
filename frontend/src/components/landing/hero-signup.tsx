"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- full page load lets Clerk refresh the session, see HeaderAuthLinks */

import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { ArrowRight, Mic, ShieldCheck, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { hasSessionCookie } from "@/lib/session-cookie";

const noSubscribe = () => () => {};

// Sign up right in the hero: why it's worth it, then the form. The plain form paints with the
// page (and works without JS, via /sign-up); Clerk's form loads once the page is idle and takes
// over, keeping what was typed.
export function HeroSignUp() {
  const t = useTranslations("landing.clock");
  const tShell = useTranslations("shell");
  // Signed-out on the server and first paint; the session cookie decides after hydration.
  const signedIn = useSyncExternalStore(noSubscribe, () => hasSessionCookie() && !location.hash.startsWith("#/"), () => false);
  const [Clerk, setClerk] = useState<ComponentType<{ email?: string }> | null>(null);
  const [typed, setTyped] = useState<string>();
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let off = false;
    // Clerk's sign-up sends signed-in visitors straight to the dashboard, so they'd never see this page.
    // A "#/..." hash is Clerk mid-flow (e.g. the Google return), which it must finish.
    if (hasSessionCookie() && !location.hash.startsWith("#/")) return;
    const load = () => import("@/components/landing/hero-signup-clerk").then((m) => { if (off) return; setTyped(email.current?.value || undefined); setClerk(() => m.default); });
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200));
    idle(() => { load().catch(() => {}); });
    return () => { off = true; };
  }, []);

  // The form lives in the pinned hero, so a plain #start jump finds it "already on screen" and does
  // nothing. Go back to the top, bring the card into view and put the cursor in it.
  useEffect(() => {
    const go = () => {
      const card = document.getElementById("start");
      if (!card) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      requestAnimationFrame(() => card.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      if (matchMedia("(pointer: fine)").matches) setTimeout(() => card.querySelector<HTMLInputElement>("input[type=email], input:not([type=hidden])")?.focus({ preventScroll: true }), 450);
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a");
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const url = new URL(a.href, location.href);
      if (url.hash !== "#start") return;
      e.preventDefault();
      go();
    };
    document.addEventListener("click", onClick, true);
    if (location.hash === "#start") go();
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <div id="start" className="ch-signup mt-5 w-full max-w-[29rem] scroll-mt-24">
      <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.025em] text-balance">{t("signup.title")}</h2>
      <p className="mt-1.5 text-[13px] font-semibold text-[#b84705]">{t("signup.offer")}</p>
      <ul className="ch-why mt-4 space-y-3">
        {([["why3", Mic], ["why1", ShieldCheck], ["why2", Timer]] as const).map(([k, Icon]) => (
          <li key={k} className="flex gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#fff1e6] text-[#c2410c]"><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-snug text-[#141414]">{t(`signup.${k}`)}</span>
              <span className="block text-[13px] leading-snug text-[#52525b]">{t(`signup.${k}Sub`)}</span>
            </span>
          </li>
        ))}
      </ul>
      {/* min-h holds the production Clerk form's height (Apple, Google, name row) so the swap shifts nothing. */}
      <div className={signedIn ? "mt-4" : "mt-4 min-h-[290px]"}>
        {signedIn ? (
          <a href="/dashboard" className="ch-cta inline-flex" style={{ height: 48 }}>{tShell("dashboard")} <ArrowRight className="h-4 w-4" aria-hidden /></a>
        ) : Clerk ? <Clerk email={typed} /> : (
          <form action="/sign-up" method="get" className="flex flex-wrap gap-2">
            <label htmlFor="hero-email" className="sr-only">{t("signup.emailLabel")}</label>
            <input ref={email} id="hero-email" name="email" type="email" required autoComplete="email" placeholder={t("signup.emailPlaceholder")}
              className="h-12 min-w-0 flex-1 basis-48 rounded-xl border border-black/10 bg-white px-4 text-[15px] text-[#141414] outline-none placeholder:text-black/40 focus-visible:ring-2 focus-visible:ring-[#e8590c]" />
            <button type="submit" className="ch-cta shrink-0" style={{ height: 48 }}>{t("startFree")} <ArrowRight className="h-4 w-4" aria-hidden /></button>
          </form>
        )}
      </div>
    </div>
  );
}
