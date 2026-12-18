"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const HeroSignUpClerk = dynamic(() => import("@/components/landing/hero-signup-clerk"), { ssr: false });

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

/** Sign-ups that began in the old homepage form come back to "/#/sso-callback" (or "/#/verify-email-address").
 * Clerk only finishes them where its SignUp is mounted, so mount it for those visits and no others. */
export function ClerkHashReturn() {
  const clerkStep = useSyncExternalStore(subscribe, () => window.location.hash.startsWith("#/"), () => false);
  if (!clerkStep) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-white/90 p-6">
      <div className="bw-card w-full max-w-md p-6"><HeroSignUpClerk /></div>
    </div>
  );
}
