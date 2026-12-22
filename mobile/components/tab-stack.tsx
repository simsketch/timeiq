import { Stack } from "expo-router";
import { useColorScheme } from "react-native";
import { face, useTheme } from "@/lib/theme";

/** A tab's own stack, so its screen gets a header (the system tab bar has none) styled like the root stack's. */
export function TabStack({ title }: { title: string }) {
  const t = useTheme();
  const bar = useColorScheme() === "dark" ? "light" : "dark";
  return (
    <Stack
      screenOptions={{
        title,
        headerStyle: { backgroundColor: t.bg },
        headerTintColor: t.primary,
        headerTitleStyle: { color: t.text, fontFamily: face(700, true) },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: t.bg },
        statusBarStyle: bar,
      }}
    />
  );
}
