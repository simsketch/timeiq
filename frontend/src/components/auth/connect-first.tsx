"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ClerkLoading, SignUp, useSignUp } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { AuthFormSkeleton } from "@/components/auth-form-skeleton";

type Next = "google" | "outlook" | "ics";

const IN_APP_BROWSER = /FBAN|FBAV|FB_IAB|Instagram/;

const GoogleG = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
);

/** Sign-up that leads with the calendar. Google: one Google sign-up, then straight into the calendar connect.
 * Outlook and iCloud: the email form makes the account, then lands on that connect step. */
export function ConnectFirst({ email, connect, returnTo }: { email?: string; connect?: string; returnTo?: string }) {
  const t = useTranslations("auth.connect");
  const { isLoaded, signUp } = useSignUp();
  const [next, setNext] = useState<Next>(connect === "outlook" || connect === "ics" ? connect : "google");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function google() {
    if (!isLoaded || !signUp) return;
    setBusy(true);
    setError(null);
    try {
      await signUp.authenticateWithRedirect({ strategy: "oauth_google", redirectUrl: "/sign-up/callback", redirectUrlComplete: returnTo ?? "/calendars?connect=google" });
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : t("failed"));
    }
  }

  // Google refuses sign-in inside app webviews (Facebook, Instagram), which is where most ad taps open.
  const inApp = useSyncExternalStore(() => () => {}, () => IN_APP_BROWSER.test(navigator.userAgent), () => false);

  // An ad's "Connect Google Calendar" lands here with ?connect=google: go straight to Google.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (connect !== "google" || autoStarted.current || !isLoaded || inApp) return;
    autoStarted.current = true;
    google();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when Clerk is ready
  }, [isLoaded]);

  function viaEmail(choice: Next) {
    setNext(choice);
    document.getElementById("email-signup")?.scrollIntoView({ behavior: "smooth", block: "center" });
    // The form remounts for the new choice; put the cursor in its email field once it's there.
    let tries = 0;
    const focus = () => {
      const input = document.querySelector<HTMLInputElement>("#email-signup input[name=emailAddress], #email-signup input[type=email]");
      if (input) input.focus({ preventScroll: true });
      else if (tries++ < 20) setTimeout(focus, 100);
    };
    setTimeout(focus, 150);
  }

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={google} disabled={busy} aria-busy={busy} className="bw-btn bw-btn--line w-full justify-center gap-3">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <GoogleG />}
        {t("google")}
      </button>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => viaEmail("outlook")} aria-pressed={next === "outlook"} className="bw-btn bw-btn--line bw-btn--sm w-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- 2KB mark */}
          <img src="/bw/mark-outlook.webp" alt="" width={22} height={22} />{t("outlook")}
        </button>
        <button type="button" onClick={() => viaEmail("ics")} aria-pressed={next === "ics"} className="bw-btn bw-btn--line bw-btn--sm w-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- 2KB mark */}
          <img src="/bw/mark-icloud.webp" alt="" width={22} height={22} />{t("icloud")}
        </button>
      </div>
      {/* Clerk may show a Cloudflare check before Google; say why the form below changed. */}
      {busy && <p role="status" className="text-center text-[14px] font-semibold">{t("quickCheck")}</p>}
      {inApp && <p role="note" className="rounded-xl bg-[var(--bw-base)] p-3 text-[14px] leading-[20px] font-semibold">{t("inApp")}</p>}
      {error && <p role="alert" className="text-[13px] text-[#b42318]">{error}</p>}
      <p className="text-center text-[13px] leading-[18px] text-[var(--bw-muted)]">{t("readOnly")}</p>

      <div className="my-2 flex items-center gap-3 text-[13px] text-[var(--bw-muted)]">
        <span className="h-px flex-1 bg-[var(--bw-line)]" />
        {next === "google" ? t("orEmail") : t(next === "outlook" ? "thenOutlook" : "thenIcloud")}
        <span className="h-px flex-1 bg-[var(--bw-line)]" />
      </div>
      <div id="email-signup" className="scroll-mt-24">
        <ClerkLoading><AuthFormSkeleton /></ClerkLoading>
        <SignUp
          key={next}
          // Someone signing up from an invite goes back to it (Clerk reads redirect_url); everyone else to their calendars.
          forceRedirectUrl={returnTo ? undefined : next === "google" ? "/calendars" : `/calendars?connect=${next}`}
          initialValues={email ? { emailAddress: email } : undefined}
          appearance={{
            variables: { colorPrimary: "#111318", borderRadius: "12px", fontSize: "15px" },
            elements: {
              rootBox: { width: "100%" },
              cardBox: { width: "100%", maxWidth: "none", boxShadow: "none", overflow: "visible" },
              card: { width: "100%", border: "none", background: "transparent", padding: "4px", boxShadow: "none", overflow: "visible" },
              header: { display: "none" },
              // Google is the button above; the form here is email only.
              socialButtonsRoot: { display: "none" },
              dividerRow: { display: "none" },
              footer: { background: "transparent" },
            },
          }}
        />
      </div>
    </div>
  );
}
