import { useSignInWithApple } from "@clerk/expo/apple";
import { useSSO } from "@clerk/expo";
import { useHostedAuth } from "@clerk/expo/hosted-auth";
import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, useColorScheme, View } from "react-native";
import { Text } from "@/components/text";
import { block } from "@/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { face, useTheme } from "@/lib/theme";

export default function SignIn() {
  const t = useTheme();
  const scheme = useColorScheme();
  const { startHostedAuth } = useHostedAuth();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const { startSSOFlow } = useSSO();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<"sign-in" | "sign-up" | "apple" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "ios") AppleAuthentication.isAvailableAsync().then(setAppleAvailable, () => {});
  }, []);

  async function apple() {
    setBusy("apple");
    setError(null);
    try {
      // Clerk's hook signs in or signs up (transfer included); cancel resolves with no session.
      const { createdSessionId, setActive } = await startAppleAuthenticationFlow();
      if (createdSessionId && setActive) await setActive({ session: createdSessionId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in with Apple didn't finish. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function google() {
    setBusy("google");
    setError(null);
    try {
      // The hosted-auth callback is already on Clerk's redirect allowlist; cancel resolves with no session.
      const { createdSessionId, setActive } = await startSSOFlow({ strategy: "oauth_google", redirectUrl: "app.timeiq://callback" });
      if (createdSessionId && setActive) await setActive({ session: createdSessionId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Google sign-in didn't finish. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function go(mode: "sign-in" | "sign-up") {
    setBusy(mode);
    setError(null);
    try {
      // Clerk's hosted page handles Google, email and password, and sign-up;
      // the session it creates is activated when the sheet closes.
      await startHostedAuth({ mode });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in didn't finish. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: t.bg }]}>
      <View style={styles.hero}>
        <Image source={require("@/assets/icon.png")} style={styles.logo} />
        <Text style={[styles.title, { color: t.text }]}>TimeIQ</Text>
        <Text style={[styles.tagline, { color: t.muted }]}>
          Your bookings, calendars and schedules in one place.
        </Text>
      </View>
      <View style={styles.actions}>
        {appleAvailable && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              scheme === "dark"
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={14}
            onPress={() => !busy && apple()}
            style={[styles.apple, { opacity: busy ? 0.5 : 1 }]}
          />
        )}
        <Pressable
          accessibilityRole="button"
          onPress={google}
          disabled={!!busy}
          style={({ pressed }) => [styles.secondary, styles.row, block(t), pressed && styles.pressed]}
        >
          {busy === "google" ? <ActivityIndicator color={t.text} /> : (
            <>
              <Ionicons name="logo-google" size={18} color={t.text} />
              <Text style={[styles.secondaryText, { color: t.text, fontFamily: face(700, true) }]}>Continue with Google</Text>
            </>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => go("sign-in")}
          disabled={!!busy}
          style={({ pressed }) => [styles.primary, { backgroundColor: t.brand, borderColor: t.brand, borderBottomColor: t.brandEdge }, pressed && styles.pressed]}
        >
          {busy === "sign-in" ? <ActivityIndicator color={t.brandText} /> : <Text style={[styles.primaryText, { color: t.brandText, fontFamily: face(700, true) }]}>Sign in</Text>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => go("sign-up")}
          disabled={!!busy}
          style={({ pressed }) => [styles.secondary, block(t), pressed && styles.pressed]}
        >
          {busy === "sign-up" ? <ActivityIndicator color={t.text} /> : <Text style={[styles.secondaryText, { color: t.text, fontFamily: face(700, true) }]}>Create an account</Text>}
        </Pressable>
        {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "space-between", padding: 24 },
  hero: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  logo: { width: 96, height: 96, borderRadius: 22 },
  title: { fontSize: 34, fontWeight: "800", letterSpacing: -0.5 },
  tagline: { fontSize: 17, textAlign: "center", maxWidth: 300, lineHeight: 24 },
  actions: { gap: 12, paddingBottom: 12 },
  apple: { width: "100%", height: 54 },
  primary: { height: 54, borderRadius: 16, borderWidth: 1.5, borderBottomWidth: 4, alignItems: "center", justifyContent: "center" },
  primaryText: { fontSize: 17, fontWeight: "700" },
  pressed: { borderBottomWidth: 1.5, marginTop: 2.5 },
  row: { flexDirection: "row", gap: 10 },
  secondary: { height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 17, fontWeight: "700" },
  error: { textAlign: "center", fontSize: 14 },
});
