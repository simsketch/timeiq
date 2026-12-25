"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ClockLoader } from "@/components/ui/clock-loader";
import { fetchBillingStatus, startCheckout, startGuestCheckout } from "@/lib/billing";

/** Hands off to Stripe Checkout. Signed-out visitors pay first and create their account after. */
export default function CheckoutRedirectPage() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const t = useTranslations("billing");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Clerk hydrates after the sign-in redirect; wait for it before asking for a token.
    if (!isLoaded) return;
    (async () => {
      try {
        if (!isSignedIn) {
          window.location.href = await startGuestCheckout();
          return;
        }
        const token = await getToken();
        // Already subscribed (or complimentary): nothing to buy. Not `entitled`, which is also true during the free meetings.
        if ((await fetchBillingStatus(token)).subscribed) {
          window.location.replace("/dashboard");
          return;
        }
        window.location.href = await startCheckout(token);
      } catch (e: any) {
        setError(e.status === 429 ? t("checkoutLimit") : e.message || t("checkoutFailed"));
      }
    })();
  }, [isLoaded, isSignedIn, getToken, t]);

  return (
    <div className="relative min-h-screen flex items-center justify-center">
      <div className="aurora-bg aurora-bg-soft" aria-hidden />
      <div className="relative text-center space-y-4">
        {error ? (
          <>
            <p className="text-muted-foreground">{error}</p>
            <div className="flex gap-2 justify-center">
              <Button asChild variant="outline"><Link href="/pricing">{t("backToPricing")}</Link></Button>
              <Button asChild><Link href="/dashboard">{t("goDashboard")}</Link></Button>
            </div>
          </>
        ) : (
          <ClockLoader size="lg" label={t("opening")} />
        )}
      </div>
    </div>
  );
}
