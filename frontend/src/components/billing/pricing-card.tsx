"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { ArrowRight, CheckCircle2, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { track } from "@/components/meta-pixel";
import { PricingInfo, fetchPricing, fmtCents, startCheckout, startGuestCheckout } from "@/lib/billing";
import { hasSessionCookie } from "@/lib/session-cookie";

const INCLUDED = ["calendars", "pages", "email", "share", "group", "locked"] as const;

const noSubscribe = () => () => {};

/** For pages inside Clerk: checks out the signed-in account directly. */
export function PricingCard({ compact = false }: { compact?: boolean }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const checkoutUrl = async () => (isSignedIn ? startCheckout(await getToken()) : startGuestCheckout());
  return <PricingCardView compact={compact} ready={isLoaded} checkoutUrl={checkoutUrl} />;
}

/** Free and paid side by side, for pages inside Clerk. */
export function PricingCards({ variant }: { variant?: "bw" }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const checkoutUrl = async () => (isSignedIn ? startCheckout(await getToken()) : startGuestCheckout());
  return (
    <div className="grid md:grid-cols-2 gap-5 max-w-4xl mx-auto items-stretch">
      <FreeCard signedIn={!!isSignedIn} bw={variant === "bw"} />
      <PricingCardView compact={false} ready={isLoaded} checkoutUrl={checkoutUrl} secondary bw={variant === "bw"} />
    </div>
  );
}

/**
 * For public pages that skip Clerk. Signed-in visitors finish on
 * /billing/checkout, which has Clerk; everyone else goes straight to Stripe.
 */
export function PublicPricingCards({ headline, variant }: { headline?: string; variant?: "bw" }) {
  const signedIn = useSyncExternalStore(noSubscribe, hasSessionCookie, () => false);
  const checkoutUrl = async () => (hasSessionCookie() ? "/billing/checkout" : startGuestCheckout());
  return (
    <div className="grid md:grid-cols-2 gap-5 max-w-4xl mx-auto items-stretch">
      <FreeCard signedIn={signedIn} headline={headline} bw={variant === "bw"} />
      <PricingCardView compact={false} ready checkoutUrl={checkoutUrl} headline={headline} secondary bw={variant === "bw"} />
    </div>
  );
}

// Block week classes for the public cards; the in-app cards keep the app's look.
const BW = {
  free: "bw-card p-7 sm:p-8 w-full flex flex-col",
  paid: "rounded-[var(--bw-r-card)] bg-[var(--bw-free-tint)] shadow-[inset_0_0_0_1.5px_var(--bw-free-tint-edge),inset_0_-5px_0_var(--bw-free-tint-edge)] p-7 sm:p-8 w-full flex flex-col",
  price: "bw-d text-[72px] font-extrabold leading-[68px] tracking-[-0.06em]",
};

const FREE_INCLUDED = ["everything", "link", "forward", "group"] as const;

/** Free to start: the first meetings are on us, no card. */
function FreeCard({ signedIn, headline, bw = false }: { signedIn: boolean; headline?: string; bw?: boolean }) {
  const t = useTranslations("pricing.cards");
  const locale = useLocale();
  const [freeMeetings, setFreeMeetings] = useState(7);
  useEffect(() => {
    fetchPricing().then((p) => p.free_meetings && setFreeMeetings(p.free_meetings)).catch(() => null);
  }, []);
  return (
    <div className={bw ? BW.free : "glass rounded-[1.75rem] p-7 sm:p-9 w-full flex flex-col"}>
      <div className={bw ? "bw-d text-[17px] font-bold mb-5" : "text-sm font-medium mb-6"}>{t("freeTitle")}</div>
      <div className="flex flex-wrap items-baseline gap-x-2 mb-2">
        <span className={bw ? BW.price : "font-display text-6xl tracking-[-0.03em]"}>{fmtCents(0, "USD", locale)}</span>
        <span className="text-muted-foreground">{t("freeFor", { count: freeMeetings })}</span>
      </div>
      <p className="text-sm text-muted-foreground mb-7 text-pretty">
        <span className="block font-medium text-foreground mb-1">{t("noCard")}</span>
        {t("freeBody", { count: freeMeetings })}
      </p>
      <ul className="space-y-2.5 mb-8 text-sm">
        {FREE_INCLUDED.map((key) => (
          <li key={key} className="flex items-start gap-2.5">
            {bw ? <span className="bw-check mt-0.5" aria-hidden /> : <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-[hsl(var(--brand))]" />}
            <span>{t(`freeIncluded.${key}`)}</span>
          </li>
        ))}
      </ul>
      {bw ? (
        signedIn ? (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- full load lets Clerk refresh the session on Clerk-free pages
          <a href="/dashboard" className="bw-btn bw-btn--ink mt-auto w-full">{t("goDashboard")}<ArrowRight className="h-4 w-4" /></a>
        ) : (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- sign-up is a Clerk page
          <a href="/sign-up" className="bw-btn bw-btn--ink mt-auto w-full" onClick={() => track("Lead", { ...(headline && { content_name: headline }) })}>{t("connectCalendars")}</a>
        )
      ) : (
      <Button asChild variant="brand" size="xl" className="w-full mt-auto">
        {signedIn ? (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- full load lets Clerk refresh the session on Clerk-free pages
          <a href="/dashboard" className="gap-2">
            {t("goDashboard")}
            <ArrowRight className="h-4 w-4" />
          </a>
        ) : (
          <Link href="/#start" className="gap-2" onClick={() => track("Lead", { ...(headline && { content_name: headline }) })}>
            {t("startFree")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </Button>
      )}
      <p className="mt-3 text-center text-[11px] text-muted-foreground">{t("signUpWith")}</p>
    </div>
  );
}

function PricingCardView({
  compact,
  ready,
  checkoutUrl,
  headline,
  secondary = false,
  bw = false,
}: {
  compact: boolean;
  ready: boolean;
  checkoutUrl: () => Promise<string>;
  // Beside the Free card, which takes the primary button.
  secondary?: boolean;
  headline?: string;
  bw?: boolean;
}) {
  const { toast } = useToast();
  const t = useTranslations("pricing.cards");
  const locale = useLocale();
  const [pricing, setPricing] = useState<PricingInfo | null>(null);
  const [pricingError, setPricingError] = useState(false);
  const [busy, setBusy] = useState(false);

  function loadPricing() {
    return fetchPricing()
      .then((p) => {
        setPricing(p);
        setPricingError(false);
      })
      .catch(() => {
        setPricing(null);
        setPricingError(true);
      });
  }

  function retryPricing() {
    setPricingError(false);
    loadPricing();
  }

  useEffect(() => {
    loadPricing();
  }, []);

  // Only a price the server confirmed is shown or sold.
  const founderOpen = !!pricing && pricing.founder_price_cents !== null && pricing.founder_seats_left > 0;
  const price = pricing
    ? founderOpen
      ? pricing.founder_price_cents!
      : pricing.standard_price_cents
    : null;
  const currency = pricing?.currency ?? "USD";

  async function subscribe() {
    if (price === null) return;
    track("InitiateCheckout", { value: price / 100, currency, ...(headline && { content_name: headline }) });
    if (!ready) return;
    setBusy(true);
    try {
      // No account needed to pay; it's created right after checkout.
      window.location.href = await checkoutUrl();
    } catch (e: any) {
      toast({ title: t("checkoutUnavailable"), description: e.message, variant: "destructive" });
      setBusy(false);
    }
  }

  let buttonLabel = founderOpen ? t("claimFounder") : t("subscribe");
  if (price === null) buttonLabel = pricingError ? t("checkoutUnavailable") : t("loadingPrice");
  if (busy) buttonLabel = t("opening");

  return (
    <div className={bw ? BW.paid : `glass rounded-[1.75rem] p-7 sm:p-9 w-full flex flex-col ${secondary ? "" : "max-w-md mx-auto"}`}>
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className={bw ? "bw-d text-[17px] font-bold" : "text-sm font-medium"}>
          {pricing ? (founderOpen ? t("founder") : t("standard")) : "TimeIQ"}
        </div>
      </div>

      {pricing && price !== null ? (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2 mb-2">
            <span className={bw ? `${BW.price} text-[var(--bw-free)]` : "font-display text-6xl tracking-[-0.03em]"}>{fmtCents(price, currency, locale)}</span>
            <span className="text-muted-foreground">{t("perYear")}</span>
          </div>
          <p className="text-sm text-muted-foreground mb-7 text-pretty">
            {founderOpen
              ? t("founderBody", { seats: pricing.founder_seats, price: fmtCents(price, currency, locale), standard: fmtCents(pricing.standard_price_cents, currency, locale) })
              : t("standardBody")}
          </p>
        </>
      ) : pricingError ? (
        <div className="mb-7" role="alert">
          <p className="font-display text-2xl tracking-[-0.02em] mb-2">{t("errorTitle")}</p>
          <p className="text-sm text-muted-foreground mb-4 text-pretty">
            {t("errorBody")}
          </p>
          <Button variant="outline" size="sm" onClick={retryPricing}>
            <RefreshCw className="h-3.5 w-3.5" />
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div className="mb-7" aria-busy="true" aria-label={t("loading")}>
          <div className="h-[3.75rem] w-40 rounded-xl bg-foreground/[0.06] animate-pulse mb-3" />
          <div className="h-4 w-full rounded bg-foreground/[0.05] animate-pulse mb-2" />
          <div className="h-4 w-2/3 rounded bg-foreground/[0.05] animate-pulse" />
        </div>
      )}

      {!compact && (
        <ul className="space-y-2.5 mb-8 text-sm">
          {INCLUDED.map((key) => (
            <li key={key} className="flex items-start gap-2.5">
              {bw ? <span className="bw-check mt-0.5" aria-hidden /> : <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />}
              <span>{t(`included.${key}`)}</span>
            </li>
          ))}
        </ul>
      )}

      {bw ? (
        <button type="button" className="bw-btn bw-btn--line mt-auto w-full" onClick={subscribe} disabled={busy || price === null}>{buttonLabel}</button>
      ) : (
      <Button
        variant={secondary ? "outline" : "default"}
        size="xl"
        className="w-full mt-auto"
        onClick={subscribe}
        disabled={busy || price === null}
      >
        {buttonLabel}
        <ArrowRight className="h-4 w-4" />
      </Button>
      )}
      <p className="mt-3 text-center text-[11px] text-muted-foreground">{t("secure")}</p>
    </div>
  );
}
