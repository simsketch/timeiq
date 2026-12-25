import { cache } from "react";
import type { EventType } from "@/components/booking/booking-flow";
import type { PublicProfile } from "@/components/booking/booking-profile";

/** null when it doesn't exist (or can't be booked), undefined when the API didn't answer. */
async function getPublic<T>(path: string): Promise<T | null | undefined> {
  try {
    const base = process.env.NEXT_PUBLIC_API_URL || "https://api.timeiq.app";
    const response = await fetch(`${base}/api/public/${path}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (response.ok) return await response.json();
    return response.status >= 500 || response.status === 429 ? undefined : null;
  } catch { return undefined; }
}

// Share one lookup between the page and its branding metadata in each request.
export const getPublicBookingProfile = cache((username: string) => getPublic<PublicProfile>(encodeURIComponent(username)));

/** The meeting itself, so its page arrives with the name and details already on it. */
export const getPublicEventType = (username: string, slug: string) => getPublic<EventType>(`${encodeURIComponent(username)}/${encodeURIComponent(slug)}`);
