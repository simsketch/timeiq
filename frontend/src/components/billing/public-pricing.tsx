import type { PricingInfo } from "@/lib/billing";
import { PublicPricingCards } from "./pricing-card";

/** The public pricing cards with the price already in the HTML (refreshed every minute), so the founder price shows at
 *  once; the cards still re-check it in the browser. If the API can't be reached they load it as before. */
export async function PublicPricing(props: { headline?: string; variant?: "bw" }) {
  let initial: PricingInfo | null = null;
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/billing/pricing`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
    if (res.ok) initial = await res.json();
  } catch { /* build or API offline: the browser loads it */ }
  return <PublicPricingCards {...props} initial={initial} />;
}
