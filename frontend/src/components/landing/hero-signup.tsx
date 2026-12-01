"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

// Sign up right in the hero. The plain form paints with the page (and works without JS, via
// /sign-up); Clerk's form loads once the page is idle and takes over, keeping what was typed.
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

  // min-h holds the production Clerk card's height (Apple, Google, name row: 325px measured) so the swap shifts nothing.
  return (
    <div id="start" className="mt-4 min-h-[326px] w-full max-w-[29rem] scroll-mt-24">
      {Clerk ? <Clerk email={typed} /> : (
        <form action="/sign-up" method="get" className="flex flex-wrap gap-2">
          <label htmlFor="hero-email" className="sr-only">{t("signup.emailLabel")}</label>
          <input ref={email} id="hero-email" name="email" type="email" required autoComplete="email" placeholder={t("signup.emailPlaceholder")}
            className="h-14 min-w-0 flex-1 basis-52 rounded-xl border border-black/10 bg-white/90 px-5 text-[15px] text-[#141414] shadow-[0_6px_20px_-8px_rgb(0_0_0/0.3)] outline-none placeholder:text-black/40 focus-visible:ring-2 focus-visible:ring-[#e8590c]" />
          <button type="submit" className="ch-cta shrink-0">{t("startFree")} <ArrowRight className="h-4 w-4" aria-hidden /></button>
        </form>
      )}
    </div>
  );
}
