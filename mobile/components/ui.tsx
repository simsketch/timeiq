import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, type KeyboardAvoidingViewProps, Platform, Pressable, ScrollView, type ScrollViewProps, StyleSheet, Switch, TextInput, View, type ViewStyle, useWindowDimensions } from "react-native";
import { Text } from "@/components/text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { face, type Theme, useTheme } from "@/lib/theme";

/** Block week's block: white face, a thin line, a thicker darker bottom edge in place of a shadow. */
export function block(t: Theme): ViewStyle {
  return { backgroundColor: t.card, borderColor: t.border, borderBottomColor: t.edge, borderWidth: 1.5, borderBottomWidth: 4 };
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[styles.card, block(t), style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  kind = "primary",
  busy,
  disabled,
  icon,
}: {
  title: string;
  onPress: () => void;
  /** cta: the one tangerine call to action on a screen; primary: ink; secondary and danger: white blocks. */
  kind?: "cta" | "primary" | "secondary" | "danger";
  busy?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  const t = useTheme();
  const [bg, fg, line, edge] =
    kind === "cta" ? [t.brand, t.brandText, t.brand, t.brandEdge]
    : kind === "primary" ? [t.primary, t.primaryText, t.primary, t.primaryEdge]
    : [t.card, kind === "danger" ? t.danger : t.text, t.border, t.edge];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor: line, borderBottomColor: edge, opacity: disabled ? 0.5 : 1 },
        // Pressed, the block sinks onto its edge; the margin keeps the layout from moving.
        pressed && { borderBottomWidth: 1.5, marginTop: 2.5 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text style={[styles.buttonText, { color: fg, fontFamily: face(700, true) }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.label, { color: t.muted }]}>{children}</Text>;
}

export function Notice({ children, tone = "info", maxScale }: { children: React.ReactNode; tone?: "info" | "warn" | "error"; maxScale?: number }) {
  const t = useTheme();
  const colors = tone === "warn" ? { bg: t.warnBg, fg: t.warnText } : tone === "error" ? { bg: t.warnBg, fg: t.danger } : { bg: t.tray, fg: t.muted };
  return (
    <View style={[styles.notice, { backgroundColor: colors.bg }]}>
      <Text style={{ color: colors.fg, fontSize: 15, lineHeight: 21 }} maxFontSizeMultiplier={maxScale ?? 2}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 16 },
  button: { minHeight: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderBottomWidth: 4, paddingHorizontal: 18 },
  buttonInner: { flexDirection: "row", alignItems: "center", gap: 8 },
  buttonText: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2 },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  notice: { borderRadius: 14, padding: 14 },
});

/** A tappable settings-style row with an icon, title, optional detail and a chevron. */
export function Row({ icon, title, detail, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; detail?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [rowStyles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={22} color={t.text} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>{title}</Text>
        {detail ? <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
}

const rowStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingVertical: 6 },
});

/** A themed single- or multi-line text input. */
export function Input(props: React.ComponentProps<typeof TextInput>) {
  const t = useTheme();
  return (
    <TextInput
      maxFontSizeMultiplier={2}
      placeholderTextColor={t.muted}
      {...props}
      style={[inputStyles.input, props.multiline && { minHeight: 88, textAlignVertical: "top" }, { color: t.text, borderColor: t.border, backgroundColor: t.card, fontFamily: face(400) }, props.style]}
    />
  );
}

/** A row of mutually exclusive choices. */
export function Segmented<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={[inputStyles.segments, { backgroundColor: t.tray }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[inputStyles.segment, on && { ...block(t), borderBottomWidth: 2.5 }]}
          >
            <Text style={{ color: on ? t.text : t.muted, fontWeight: "600", fontSize: 14 }} numberOfLines={1} maxFontSizeMultiplier={1.2}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Wrapping pill choices, for picking one value from a short list. */
export function Chips<T extends string | number>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={inputStyles.chips}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[inputStyles.chip, on ? { backgroundColor: t.primary, borderColor: t.primary, borderBottomColor: t.primaryEdge } : block(t), { borderBottomWidth: 3 }]}
          >
            <Text style={{ color: on ? t.primaryText : t.text, fontWeight: "600" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A label and explanation beside an on/off switch. */
export function ToggleRow({ title, detail, value, onChange, disabled }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <View style={[rowStyles.row, { opacity: disabled ? 0.5 : 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: "500" }}>{title}</Text>
        {detail ? <Text style={{ color: t.muted, fontSize: 13, marginTop: 2, lineHeight: 18 }}>{detail}</Text> : null}
      </View>
      {/* React Native pins a switch to the top of its row unless told otherwise. */}
      <Switch style={{ alignSelf: "center" }} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: t.switchOn }} accessibilityLabel={title} />
    </View>
  );
}

/** Caps content at a readable width and centres it (iPad); phones are narrower, so it changes nothing there. */
export const readable = { width: "100%", maxWidth: 720, alignSelf: "center" } as const;

/**
 * True when the window is wide enough for side-by-side panes: iPad, and the inner display of an
 * unfolded iPhone Duo (669pt portrait). Phones, the Duo's cover display included, stay under 640.
 * Read from the live window, so rotating, folding and Split View re-lay out at once.
 */
export function useWide(): boolean {
  return useWindowDimensions().width >= 640;
}

/**
 * True when there is room for a list and a detail side by side (840pt and up): iPad, and an unfolded
 * iPhone Duo held in landscape. The Duo's inner display in portrait (669pt) keeps a single column.
 */
export function useSplit(): boolean {
  return useWindowDimensions().width >= 840;
}

/** Clear space kept around the iPhone Duo's fold: panes stop HINGE / 2 short of it on each side. */
export const HINGE = 32;

/**
 * Where the unfolded iPhone Duo's inner display (951 x 669pt) folds; null on every other screen.
 * `x`: a vertical fold (held like a book), in the root stack's content coordinates (it pads by the side insets).
 * `below`: a horizontal fold (held like a laptop), as the height from the fold to the bottom of the screen.
 * UIKit's hinge API (UIHinge.h / UIHingeInteraction.h, iOS 27.1) reports the hinge's status and angle but not
 * where the fold is, so this uses the display's midpoint across its long side, flat or half-open alike.
 */
export function useFold(): { x: number; below?: undefined } | { below: number; x?: undefined } | null {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [long, short] = [Math.round(Math.max(width, height)), Math.round(Math.min(width, height))];
  if (long !== 951 || short !== 669) return null;
  return width > height ? { x: width / 2 - insets.left } : { below: height / 2 };
}

/**
 * A scrolling page whose content splits into two panes at an unfolded Duo's fold (held like a book).
 * Everywhere else it is one ScrollView with `first` then `second`, exactly as before.
 */
export function FoldSplit({ first, second, ...props }: ScrollViewProps & { first: React.ReactNode; second: React.ReactNode }) {
  const t = useTheme();
  const fold = useFold();
  if (!fold?.x)
    return (
      <ScrollView {...props}>
        {first}
        {second}
      </ScrollView>
    );
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <ScrollView {...props} style={{ width: fold.x, flexGrow: 0, flexShrink: 0, borderRightWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
        {first}
      </ScrollView>
      <ScrollView {...props}>{second}</ScrollView>
    </View>
  );
}

/**
 * Keeps a page's fields above the keyboard. Entering, leaving or rotating Split View on the iPhone Duo, iOS announces a
 * keyboard of zero height, and a plain KeyboardAvoidingView then cuts the page off partway down; this one ignores it.
 */
export function KeyboardPad(props: KeyboardAvoidingViewProps) {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    const [show, hide] = Platform.OS === "ios" ? (["keyboardWillShow", "keyboardWillHide"] as const) : (["keyboardDidShow", "keyboardDidHide"] as const);
    const subs = [Keyboard.addListener(show, (e) => setEnabled(e.endCoordinates.height > 0)), Keyboard.addListener(hide, () => setEnabled(true))];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return <KeyboardAvoidingView behavior="padding" enabled={enabled} {...props} />;
}

const inputStyles = StyleSheet.create({
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  segments: { flexDirection: "row", borderRadius: 12, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
});
