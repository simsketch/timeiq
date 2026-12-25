import { createContext, useContext } from "react";
import { Text as RNText, StyleSheet, type TextProps } from "react-native";
import { face, fonts } from "@/lib/theme";

const Nested = createContext(false);

/**
 * React Native's Text in the app's faces: Inter by weight, and Bricolage Grotesque for headings
 * (weight 800, or bold at 18pt and up). Custom faces carry their own weight, so fontWeight is dropped
 * (Android would fake-bold it). A nested Text with no weight of its own inherits its parent's face.
 */
export function Text(props: TextProps) {
  const nested = useContext(Nested);
  const s = StyleSheet.flatten(props.style) ?? {};
  const plain = !fonts.on || !!s.fontFamily || (nested && !s.fontWeight);
  const heading = s.fontWeight === "800" || s.fontWeight === "900" || ((s.fontWeight === "700" || s.fontWeight === "bold") && (s.fontSize ?? 14) >= 18);
  // The largest accessibility sizes (3x) left one sentence per screen and clipped amounts; twice the size still fits.
  const el = <RNText maxFontSizeMultiplier={2} {...props} style={plain ? props.style : [props.style, { fontFamily: face(s.fontWeight, heading), fontWeight: undefined }]} />;
  return nested ? el : <Nested.Provider value>{el}</Nested.Provider>;
}
