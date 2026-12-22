import { Appearance, useColorScheme } from "react-native";
import { getPref, setPref } from "@/lib/prefs";

const light = {
  // Block week (the website's palette): grey base, white blocks, ink text and actions, one tangerine accent.
  bg: "#f4f5f7",
  card: "#ffffff",
  text: "#111318",
  muted: "#62656b",
  border: "#e5e7eb",
  /** The darker bottom edge that makes a card or button read as a block. */
  edge: "#d9dce3",
  /** Grey tray behind grouped content (segmented controls, empty states). */
  tray: "#eaecf0",
  primary: "#111318",
  primaryText: "#ffffff",
  primaryEdge: "#000000",
  /** A switch that is on. Its thumb is always white, so this must stay dark enough to show it. */
  switchOn: "#111318",
  brand: "#f2690d",
  brandEdge: "#c8500a",
  /** Label on a tangerine block: ink in both modes (white on #f2690d is too faint). */
  brandText: "#111318",
  danger: "#dc2626",
  warnBg: "#fef3c7",
  warnText: "#78350f",
  busy: "#94a3b8",
  now: "#f2690d",
};

const dark: typeof light = {
  bg: "#0b0c0e",
  card: "#18191d",
  text: "#f2f2f3",
  muted: "#9c9ea3",
  border: "#2a2c31",
  edge: "#3a3d44",
  tray: "#141519",
  primary: "#f2f2f3",
  primaryText: "#111318",
  primaryEdge: "#b8bcc4",
  switchOn: "#7b808a",
  brand: "#f2690d",
  brandEdge: "#c8500a",
  brandText: "#111318",
  danger: "#f87171",
  warnBg: "#422006",
  warnText: "#fde68a",
  busy: "#64748b",
  now: "#f2690d",
};

export type Theme = typeof light;

/** Faces loaded in the root layout: Bricolage Grotesque for headings and buttons, Inter for body text. */
export const FONTS = {
  Inter_400Regular: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
  Inter_500Medium: require("@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf"),
  Inter_600SemiBold: require("@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf"),
  Inter_700Bold: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
  BricolageGrotesque_700Bold: require("@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf"),
  BricolageGrotesque_800ExtraBold: require("@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf"),
};

/** Set once by the root layout before anything renders; stays false (system font) if the fonts failed or were slow. */
export const fonts = { on: false, settled: false };

/** The face for a weight, or undefined (system font) until the fonts have loaded. */
export function face(weight: string | number | undefined, display = false): string | undefined {
  if (!fonts.on) return undefined;
  const w = weight === "bold" ? 700 : Number(weight) || 400;
  if (display || w >= 800) return w >= 800 ? "BricolageGrotesque_800ExtraBold" : "BricolageGrotesque_700Bold";
  return w >= 700 ? "Inter_700Bold" : w >= 600 ? "Inter_600SemiBold" : w >= 500 ? "Inter_500Medium" : "Inter_400Regular";
}

export type AppearancePref = "light" | "dark" | "system";

/** Apply the Settings choice app-wide (RN theme, status bar, native headers and pickers). Light unless chosen otherwise. */
export const appearance: { current: AppearancePref } = { current: "light" };
export function setAppearance(a: AppearancePref, save = true) {
  appearance.current = a;
  Appearance.setColorScheme(a === "system" ? "unspecified" : a);
  if (save) setPref("appearance", a);
}
setAppearance("light", false);
export const appearanceReady = getPref("appearance").then((v) => {
  const a: AppearancePref = v === "dark" || v === "system" ? v : "light";
  if (a !== "light") setAppearance(a, false);
});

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
