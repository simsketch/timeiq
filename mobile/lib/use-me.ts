import { useEffect, useSyncExternalStore } from "react";
import { type Me, useApi } from "./api";

let cached: Me | null = null;
let failed = false;
let loading = false;
// Bumped on sign-out, so a fetch still in flight can't hand the old profile to the next account.
let session = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** One fetch shared by every screen: three tries with a pause between, then it waits for the next mount or retry. */
async function load(api: ReturnType<typeof useApi>) {
  if (cached || loading) return;
  const mine = session;
  loading = true;
  failed = false;
  emit();
  for (let i = 0; i < 3 && !cached; i++) {
    if (i) await new Promise((r) => setTimeout(r, i * 1500));
    const me = await api<Me>("/api/me").catch(() => null);
    if (mine !== session) return;
    cached ??= me;
  }
  loading = false;
  failed = !cached;
  emit();
}

/** The TimeIQ profile (time zone, username), fetched once per session. */
export function useMe(): Me | null {
  const api = useApi();
  const me = useSyncExternalStore(subscribe, () => cached);
  useEffect(() => {
    load(api);
  }, [api]);
  return me;
}

/** For a screen that can't show anything without the profile: whether loading it gave up, and a way to try again. */
export function useMeRetry(): { failed: boolean; retry: () => void } {
  const api = useApi();
  const gaveUp = useSyncExternalStore(subscribe, () => failed);
  return { failed: gaveUp, retry: () => load(api) };
}

/** Replace the cached profile after an edit, so every screen sees it. */
export function rememberMe(me: Me) {
  cached = me;
  emit();
}

// Other things kept in memory for the signed-in account (the open chat, calendar choices) are dropped with the profile.
const forgetters = new Set<() => void>();
export const onForget = (f: () => void) => void forgetters.add(f);

export function forgetMe() {
  cached = null;
  failed = false;
  loading = false;
  session++;
  forgetters.forEach((f) => f());
}
