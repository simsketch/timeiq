import { useAuth } from "@clerk/expo";
import { useCallback, useLayoutEffect, useRef } from "react";
import { API_URL, SCREENSHOT_MODE } from "./config";
import { screenshotResponse } from "./screenshot-fixtures";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let synced: string | null = null;

/** Turn FastAPI's error body (a string or a list of field errors) into one line. */
function detailOf(body: unknown, fallback: string): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { msg?: string; loc?: unknown[] };
    // "billing_email" and "Value error, x is not…" as "Billing email: x is not…", like the website.
    const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "";
    return [field, first.msg?.replace(/^Value error, /, "")].filter(Boolean).join(": ") || fallback;
  }
  return fallback;
}

const TIMED_OUT = "The request timed out. Check your connection and try again.";
export const OFFLINE = "Can't reach TimeIQ. Check your connection and try again.";

export async function apiRequest<T>(token: string | null, path: string, init: RequestInit = {}): Promise<T> {
  // fetch has no time limit of its own, so a dead connection would spin forever.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 65_000); // the server gives up at 60 seconds; a shorter limit here would retry work it is still doing
  let res: Response;
  let body: unknown = null;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (res.status !== 204) body = await res.json().catch(() => null);
  } catch {
    throw new Error(timedOut ? TIMED_OUT : OFFLINE);
  } finally {
    clearTimeout(timer);
  }
  // A timeout while the body was being read was swallowed above.
  if (timedOut) throw new Error(TIMED_OUT);
  if (res.status === 204) return undefined as T;
  if (res.status === 402) throw new ApiError(402, "You've used your free meetings, so your booking link is paused. Your bookings and calendars are safe.");
  if (!res.ok) throw new ApiError(res.status, detailOf(body, res.status >= 500 ? "TimeIQ had a problem. Try again in a minute." : `Request failed (${res.status})`));
  return body as T;
}

/** A fetcher that signs requests with the Clerk session, creating the TimeIQ
 * account on first use (as the website does). */
const screenshotApi = async <T,>(path: string, init?: RequestInit): Promise<T> => screenshotResponse(path, init) as T;

// What the widgets show may have changed: a request that wrote something, or a calendar shown or hidden.
const changeListeners = new Set<() => void>();
export const changed = () => changeListeners.forEach((l) => l());
export function onChanged(l: () => void): () => void {
  changeListeners.add(l);
  return () => void changeListeners.delete(l);
}

type GetToken = (options?: { skipCache?: boolean }) => Promise<string | null>;

/** Signed requests for one session, outside React (lib/background.ts) or through useApi. */
export const apiFor = (getToken: GetToken) =>
  async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = await getToken();
    const send = async (t: string | null) => {
      const body = await apiRequest<T>(t, path, init);
      if (init?.method && init.method !== "GET") changed();
      return body;
    };
    try {
      return await send(token);
    } catch (e) {
      if (!token || !(e instanceof ApiError) || e.status !== 401) throw e;
      // The cached token may have just expired: ask Clerk for a new one and try once more.
      const fresh = await getToken({ skipCache: true });
      if (!fresh) throw e;
      return send(fresh);
    }
  };

export function useApi() {
  const { getToken, userId } = useAuth();
  // @clerk/expo returns a new getToken every render; keeping it out of the deps
  // keeps `api` stable, so effects that depend on it don't refetch in a loop.
  const getTokenRef = useRef(getToken);
  useLayoutEffect(() => {
    getTokenRef.current = getToken;
  });
  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const token = await getTokenRef.current();
      if (token && userId && synced !== userId) {
        await apiRequest(token, `/api/me/sync?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`, { method: "POST" }).then(
          // A failed sync is retried on the next request; otherwise a new account is never created this session.
          () => { synced = userId; },
          () => undefined
        );
      }
      return apiFor((options) => getTokenRef.current(options))<T>(path, init);
    },
    [userId]
  );
  return SCREENSHOT_MODE ? screenshotApi : api;
}

export interface Me {
  id: string;
  username: string;
  username_aliases?: string[];
  email: string;
  name: string | null;
  timezone: string;
  image_url: string | null;
  invoicing_enabled?: boolean;
  weekly_hours_target?: number;
  weekly_summary_enabled?: boolean;
  push_tips_opt_in?: boolean;
  push_tips_asked_at?: string | null;
  push_tips_offer?: boolean;
  booking_scene?: string | null;
  booking_logo?: string | null;
  booking_white_label?: boolean;
}

export interface Booking {
  id: string;
  event_type_id: string;
  visitor_name: string;
  visitor_email: string;
  visitor_notes: string | null;
  visitor_phone?: string | null;
  visitor_company?: string | null;
  visitor_url?: string | null;
  guest_emails?: string[];
  /** Lowercased address -> answer to the calendar invite; missing means no answer yet. */
  guest_responses?: Record<string, "accepted" | "declined" | "tentative">;
  /** Lowercased address -> the start of the new time they suggested with that answer. */
  proposed_times?: Record<string, string>;
  starts_at: string;
  ends_at: string;
  timezone: string;
  status: string;
  price_cents: number | null;
  refund_status?: string | null;
  currency: string;
  rescheduled_from_id?: string | null;
  title?: string | null;
  series_id?: string | null;
}

export interface CachedEvent {
  id: string;
  calendar_source_id: string;
  title: string | null;
  starts_at: string;
  ends_at: string;
  is_all_day: boolean;
  /** All-day events only: the first date and the date after the last ("2026-12-25"). */
  start_date: string | null;
  end_date: string | null;
  source_name: string | null;
  source_color?: string | null;
  meeting_url?: string | null;
  travel_minutes?: number;
}

export interface EventType {
  id: string;
  name: string;
  slug: string;
  duration: number;
  location: string | null;
  is_active: boolean;
  description?: string | null;
  price_cents?: number | null;
  currency?: string;
  color?: string;
  buffer_time?: number;
  max_bookings_per_day?: number | null;
  min_notice_minutes?: number;
  max_days_ahead?: number | null;
  reminder_minutes?: number[];
  remind_host?: boolean;
  collect_phone?: boolean;
  require_phone?: boolean;
  collect_company?: boolean;
  require_company?: boolean;
  collect_url?: boolean;
  require_url?: boolean;
}

export interface CalendarSource {
  id: string;
  type: string;
  name: string;
  ics_url: string | null;
  /** The phone a "device" calendar comes from. */
  device_id?: string | null;
  is_active: boolean;
  last_synced_at: string | null;
  sync_status: string;
  last_sync_error: string | null;
  color?: string | null;
}

export interface AvailabilityRule {
  day_of_week: number; // 0 = Monday
  start_time: string; // "09:00:00"
  end_time: string;
  is_active: boolean;
}

export interface BillingStatus {
  enabled: boolean;
  entitled: boolean;
  subscribed: boolean;
  free_meetings: number;
  free_meetings_left: number | null;
  status?: string;
  plan?: string | null;
  current_period_end?: string | null;
  /** Set when the plan ends instead of renewing. */
  cancel_at?: string | null;
  has_customer?: boolean;
}
