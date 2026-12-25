const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

let userSynced = false;

// What to say when the API itself says nothing. The Toaster, on every page, swaps in the page's language.
let texts = { offline: "Couldn’t reach TimeIQ. Check your connection and try again.", failed: "Request failed" };
export function setErrorTexts(next: typeof texts) {
  texts = next;
}

// Pages a lapsed subscriber can still use (billing, export, account deletion).
// A 402 there surfaces as an error message and leaves them on the page.
export const UNGATED_PATHS = ["/settings", "/admin", "/bookings"];

const LOCATION_PREFIXES = ["body", "query", "path", "header", "cookie"];

function fieldName(loc: unknown): string {
  if (!Array.isArray(loc)) return "";
  // FastAPI prefixes the field with where it came from ("body", "query", ...).
  const parts = loc.filter((p, i) => !(i === 0 && LOCATION_PREFIXES.includes(String(p))));
  return parts
    .map((p) => String(p).replace(/_/g, " "))
    .join(" ")
    .trim();
}

/** Turn a FastAPI error `detail` (a string, an object or a list of them) into one readable message. */
export function errorMessage(detail: unknown, fallback = "Request failed"): string {
  if (detail == null || detail === "") return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((d) => errorMessage(d, "")).filter(Boolean);
    return messages.length ? Array.from(new Set(messages)).join("; ") : fallback;
  }
  if (typeof detail === "object") {
    const d = detail as Record<string, unknown>;
    const msg =
      typeof d.msg === "string" ? d.msg : typeof d.message === "string" ? d.message : null;
    if (msg) {
      const field = fieldName(d.loc);
      const clean = msg.replace(/^Value error, /, "");
      return field ? `${field[0].toUpperCase()}${field.slice(1)}: ${clean}` : clean;
    }
    if ("detail" in d) return errorMessage(d.detail, fallback);
    return fallback;
  }
  return String(detail);
}

/**
 * Which translated message (common.errors.*) fits a failed public request:
 * a dead link, a time someone else just took, no connection, or anything else.
 */
export function errorKind(error: unknown): "linkInvalid" | "slotTaken" | "offline" | "generic" {
  const status = (error as { status?: number } | null)?.status;
  if (status === 404 || status === 410) return "linkInvalid";
  if ((error as { offline?: boolean } | null)?.offline) return "offline";
  return status === 409 ? "slotTaken" : "generic";
}

/** The request never got an answer (offline, server down, too busy), so it says nothing about what was asked for. */
export function isOutage(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return !status || status === 429 || status >= 500;
}

/** Throws an Error whose message is the API's own (English) detail and whose `status` is the HTTP status. */
export async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_BASE}${path}`;

  // Sync user from Clerk once per session on first authenticated request
  const authHeader = (options?.headers as Record<string, string>)?.Authorization;
  // "Bearer null": asked before the session was ready. The sync that sets a new account's time zone waits for a real token.
  if (!userSynced && authHeader && authHeader !== "Bearer null" && !path.includes("/api/me/sync")) {
    userSynced = true;
    const syncUrl = `${API_BASE}/api/me/sync?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
    fetch(syncUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
    }).catch(() => {}); // fire-and-forget
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  }).catch(() => {
    // Browsers name this themselves, in English: "Load failed", "Failed to fetch", "NetworkError…".
    throw Object.assign(new Error(texts.offline), { offline: true });
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: texts.failed }));

    // Subscription lapsed or missing: send them to pricing.
    if (res.status === 402) {
      const onUngatedPage =
        typeof window !== "undefined" &&
        UNGATED_PATHS.some((p) => window.location.pathname.startsWith(p));
      if (typeof window !== "undefined" && !onUngatedPage) {
        window.location.href = "/pricing?reason=subscription";
      }
      throw Object.assign(new Error("This needs an active subscription."), { status: 402 });
    }

    // Retry once on "User not found" in case sync hasn't completed yet
    if (
      res.status === 404 &&
      typeof error.detail === "string" &&
      error.detail.includes("User not found")
    ) {
      const syncUrl = `${API_BASE}/api/me/sync?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
      const syncRes = await fetch(syncUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...options?.headers,
        },
      });
      if (syncRes.ok) {
        return apiFetch<T>(path, options);
      }
    }

    throw Object.assign(new Error(errorMessage(error?.detail ?? error?.error_description)), { status: res.status });
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}
