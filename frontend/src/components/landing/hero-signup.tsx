"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { ArrowRight, Check } from "lucide-react";
import { useTranslations } from "next-intl";

// Sign up right in the hero: why it's worth it, then the form. The plain form paints with the
// page (and works without JS, via /sign-up); Clerk's form loads once the page is idle and takes
// over, keeping what was typed.
export function HeroSignUp() {
  const t = useTranslations("landing.clock");
  const [Clerk, setClerk] = useState<ComponentType<{ email?: string }> | null>(null);
  const [typed, setTyped] = useState<string>();
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let off = false;
    const load = () => import("@/components/landing/hero-signup-clerk").then((m) => { if (off) return; setTyped(email.current?.value || undefined); setClerk(() => m.default); });
    const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200));
    idle(() => { load().catch(() => {}); });
    return () => { off = true; };
  }, []);

  return (
    <div id="start" className="ch-signup mt-5 w-full max-w-[29rem] scroll-mt-24">
      <h2 className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">{t("signup.title")}</h2>
      <p className="mt-1 text-sm font-semibold text-[#b84705]">{t("signup.offer")}</p>
      <ul className="ch-why mt-3 space-y-1.5 text-[14px] leading-snug text-[#3f3f46]">
        {(["why1", "why2", "why3"] as const).map((k) => (
          <li key={k} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#F2690D]" aria-hidden />{t(`signup.${k}`)}</li>
        ))}
      </ul>
      {/* min-h holds the production Clerk form's height (Apple, Google, name row) so the swap shifts nothing. */}
      <div className="mt-4 min-h-[290px]">
        {Clerk ? <Clerk email={typed} /> : (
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
