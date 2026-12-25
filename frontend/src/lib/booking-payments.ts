export const BOOKING_CURRENCIES = ["usd", "eur", "gbp", "cad", "aud", "nzd", "chf", "sgd", "hkd"];

export function bookingPrice(cents: number, currency: string, locale = "en") {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

export interface ConnectStatus {
  enabled: boolean;
  status: "not_connected" | "needs_info" | "ready";
  charges_enabled: boolean;
  payouts_enabled: boolean;
}

/** Which message fits a cancelled booking's refund. undefined when no payment was taken. */
export function refundMessage(status: string | null | undefined) {
  switch (status) {
    case "succeeded": return "refunded";
    case "pending":
    case "requires_action": return "refundPending";
    case "failed":
    case "canceled": return "refundFailed";
    case "disputed": return "refundDisputed";
    case "not_eligible": return "noRefund";
  }
}
