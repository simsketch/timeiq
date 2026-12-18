"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- full page loads are deliberate, see HeaderAuthLinks */

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { hasSessionCookie } from "@/lib/session-cookie";

const noSubscribe = () => () => {};
// On the dark landing hero the primary action is a plain white pill.
const PILL = "rounded-full bg-white px-3.5 sm:px-5 text-[#050505] shadow-none hover:bg-white/85";


/** Sign-in links for public pages, without loading Clerk. Plain <a> on purpose: a full page load
 * lets Clerk refresh an expired session; a client-side <Link> would bounce signed-in people to sign-in. */
export function HeaderAuthLinks({ onDark = false, variant }: { onDark?: boolean; variant?: "bw" }) {
  // Signed-out on the server and first paint; the cookie decides after hydration.
  const signedIn = useSyncExternalStore(noSubscribe, hasSessionCookie, () => false);
  const t = useTranslations("shell");
  // Full page loads take a beat; a spinner on the clicked button shows the click landed.
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    const reset = () => setPending(null); // back/forward cache restores the page mid-spin
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const spin = (key: string) => pending === key ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null;

  if (variant === "bw") {
    // Block week: text link for Sign in, the ink button for the main action (orange stays for the page's CTA).
    return signedIn ? (
      <a href="/dashboard" onClick={() => setPending("dashboard")} aria-busy={pending === "dashboard"} className="bw-btn bw-btn--ink bw-btn--sm">
        {t("dashboard")}{spin("dashboard") ?? <ArrowRight className="h-4 w-4" aria-hidden />}
      </a>
    ) : (
      <>
        <a href="/sign-in" onClick={() => setPending("signIn")} aria-busy={pending === "signIn"} className="bw-d inline-flex items-center gap-1.5 px-2 text-[15px] font-semibold">{t("signIn")}{spin("signIn")}</a>
        <a href="/sign-up" onClick={() => setPending("start")} aria-busy={pending === "start"} className="bw-btn bw-btn--ink bw-btn--sm">{t("startFree")}{spin("start")}</a>
      </>
    );
  }

  if (signedIn) {
    return (
      <a href="/dashboard" onClick={() => setPending("dashboard")} aria-busy={pending === "dashboard"}>
        <Button variant="default" className={onDark ? PILL : undefined}>
          {t("dashboard")}
          {spin("dashboard") ?? <ArrowRight className="h-4 w-4" />}
        </Button>
      </a>
    );
  }
  return (
    <>
      <a href="/sign-in" onClick={() => setPending("signIn")} aria-busy={pending === "signIn"}>
        <Button variant="ghost" className={onDark ? "px-2 text-[#b6b5b5] hover:bg-transparent hover:text-white sm:px-4" : undefined}>{t("signIn")}{spin("signIn")}</Button>
      </a>
      <a href="/#start">
        <Button variant="default" className={onDark ? PILL : undefined}>
          {t("startFree")}
          {/* Hidden on phones so longer translations still fit beside Sign in. */}
          <ArrowRight className="hidden h-4 w-4 sm:block" />
        </Button>
      </a>
    </>
  );
}
