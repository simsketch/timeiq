import { Bricolage_Grotesque, Inter } from "next/font/google";

// Block week type, loaded only on the pages that use it. Bricolage has no CJK glyphs; the stacks in bw.css fall back.
export const bwDisplay = Bricolage_Grotesque({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--bw-font-display", display: "swap" });
export const bwBody = Inter({ subsets: ["latin"], variable: "--bw-font-body", display: "swap" });
export const bwFonts = `${bwDisplay.variable} ${bwBody.variable}`;
