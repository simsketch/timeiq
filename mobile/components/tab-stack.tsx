import { Stack } from "expo-router";
import { useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { face, useTheme } from "@/lib/theme";

/** A tab's own stack, so its screen gets a header (the system tab bar has none) styled like the root stack's. */
export function TabStack({ title }: { title: string }) {
  const t = useTheme();
  // Read inside the tab, so these cover the tab bar when iOS puts it down one side.
  const { left, right } = useSafeAreaInsets();
  const bar = useColorScheme() === "dark" ? "light" : "dark";
  return (
    <Stack
      screenOptions={{
        title,
        headerStyle: { backgroundColor: t.bg },
        headerTintColor: t.primary,
        headerTitleStyle: { color: t.text, fontFamily: face(700, true) },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: t.bg, paddingLeft: left, paddingRight: right },
        statusBarStyle: bar,
      }}
    />
  );
}
