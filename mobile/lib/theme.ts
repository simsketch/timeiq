import { useColorScheme } from "react-native";

const light = {
  // Block week (the website's palette): grey base, white blocks, ink text and actions, one tangerine accent.
  bg: "#f4f5f7",
  card: "#ffffff",
  text: "#111318",
  muted: "#62656b",
  border: "#e5e7eb",
  primary: "#111318",
  primaryText: "#ffffff",
  brand: "#f2690d",
  danger: "#dc2626",
  warnBg: "#fef3c7",
  warnText: "#78350f",
  busy: "#94a3b8",
  now: "#f2690d",
};

const dark: typeof light = {
  bg: "#0b0b0c",
  card: "#17171a",
  text: "#f2f2f3",
  muted: "#9c9ea3",
  border: "#2a2a2e",
  primary: "#f4efe3",
  primaryText: "#141414",
  brand: "#f2690d",
  danger: "#f87171",
  warnBg: "#422006",
  warnText: "#fde68a",
  busy: "#64748b",
  now: "#f2690d",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}

/** One stable accent per event type, matching the website's palette. */
export const PALETTE = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6", "#ef4444"];
export function colorFor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
