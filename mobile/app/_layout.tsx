import { ClerkProvider, useAuth, useClerk } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Stack } from "expo-router";
import { ShareIntentProvider } from "expo-share-intent";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useCallback, useEffect, useState } from "react";
import { AppState, LogBox, StyleSheet, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Notice, readable, useWide } from "@/components/ui";
import { OFFLINE } from "@/lib/api";
import { CLERK_PUBLISHABLE_KEY, SCREENSHOT_MODE } from "@/lib/config";
import { THIS_DEVICE } from "@/lib/device-calendars";
import { FONTS, appearanceReady, face, fonts, useTheme } from "@/lib/theme";
import { releasePush } from "@/lib/push";
import { forgetMe } from "@/lib/use-me";
import "@/lib/widget-snapshot"; // so forgetMe clears the widgets even when the app opens already signed out

// A link straight to a screen (tapping a widget) keeps the tabs underneath, so there is a way back.
export const unstable_settings = { anchor: "(app)" };

SplashScreen.preventAutoHideAsync().catch(() => undefined);
if (SCREENSHOT_MODE) LogBox.ignoreAllLogs();

/** How long the splash screen waits for Clerk before saying what it is waiting for. */
const SLOW_AFTER = 8000;
const RETRY_EVERY = 5000;

function Offline({ onRetry }: { onRetry?: () => void }) {
  const t = useTheme();
  return (
    <View style={[styles.offline, { backgroundColor: t.bg }]}>
      <Notice tone="error">{OFFLINE}</Notice>
      <Button title="Try again" kind="secondary" busy={!onRetry} onPress={() => onRetry?.()} />
    </View>
  );
}

function Routes({ offline, setOffline, retry }: { offline: boolean; setOffline: (offline: boolean) => void; retry: () => void }) {
  const auth = useAuth();
  const isLoaded = SCREENSHOT_MODE || auth.isLoaded;
  const isSignedIn = SCREENSHOT_MODE || auth.isSignedIn;
  const failed = useClerk().status === "error";
  // Whose screens are up. Clerk can go from one account to another without signing out in between.
  const [account, setAccount] = useState(auth.userId);
  const switched = !!account && !!auth.userId && account !== auth.userId;
  const t = useTheme();
  // Side insets are zero on phones and iPad; an unfolded iPhone Duo in landscape puts the status bar on the right.
  const insets = useSafeAreaInsets();
  // On a wide window a sheet floats clear of that column, so it needs no side padding of its own.
  const sheet = { presentation: "modal" as const, ...(useWide() && { contentStyle: { backgroundColor: t.bg } }) };
  const bar = useColorScheme() === "dark" ? "light" : "dark";
  useEffect(() => {
    if (isLoaded || offline) SplashScreen.hideAsync().catch(() => undefined);
    if (isLoaded) return setOffline(false);
    if (failed) setOffline(true);
    const timer = setTimeout(failed ? retry : () => setOffline(true), failed ? RETRY_EVERY : SLOW_AFTER);
    return () => clearTimeout(timer);
  }, [isLoaded, offline, failed, setOffline, retry]);
  useEffect(() => {
    if (switched) forgetMe();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the new account's screens may mount only after the line above
    setAccount(auth.userId);
  }, [switched, auth.userId]);
  // A session can end without the Sign out button (expired, or ended from another device): the next account must not get this one's profile.
  useEffect(() => {
    if (SCREENSHOT_MODE || !auth.isLoaded || auth.isSignedIn) return;
    forgetMe();
    releasePush();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") releasePush(); });
    return () => sub.remove();
  }, [auth.isLoaded, auth.isSignedIn]);
  if (!isLoaded) return offline ? <Offline onRetry={failed ? retry : undefined} /> : null;
  if (switched) return null;
  return (
    <>
      {/* Explicit, and set per screen too: "auto" left white text over light screens, and a pushed screen kept the old style after an Appearance change. */}
      <StatusBar style={bar} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.bg },
          headerTintColor: t.primary,
          headerTitleStyle: { color: t.text, fontFamily: face(700, true) },
          contentStyle: { backgroundColor: t.bg, paddingLeft: insets.left, paddingRight: insets.right },
          headerShadowVisible: false,
          statusBarStyle: bar,
        }}
      >
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!!isSignedIn}>
          {/* Unpadded so the system tab bar can take the Duo's side column; the tabs pad their own pages. */}
          <Stack.Screen name="(app)" options={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }} />
          <Stack.Screen name="booking/[id]" options={{ title: "Booking", headerBackTitle: "Back" }} />
          <Stack.Screen name="new-booking" options={{ title: "New booking", ...sheet }} />
          <Stack.Screen name="calendars" options={{ title: "Calendars", headerBackTitle: "Account" }} />
          <Stack.Screen name="device-calendars" options={{ title: `Calendars on this ${THIS_DEVICE}`, ...sheet }} />
          <Stack.Screen name="availability" options={{ title: "Availability", headerBackTitle: "Account" }} />
          <Stack.Screen name="event-types" options={{ title: "Event types", headerBackTitle: "Account" }} />
          <Stack.Screen name="settings" options={{ title: "Settings", headerBackTitle: "Account" }} />
          <Stack.Screen name="email-addresses" options={{ title: "Linked emails", headerBackTitle: "Settings" }} />
          <Stack.Screen name="api-tokens" options={{ title: "AI assistants and API", headerBackTitle: "Settings" }} />
          <Stack.Screen name="new-meeting" options={{ title: "Find a time", ...sheet }} />
          <Stack.Screen name="meeting/[id]" options={{ title: "Group meeting", headerBackTitle: "Back" }} />
          <Stack.Screen name="time" options={{ title: "Time", headerBackTitle: "Account" }} />
          <Stack.Screen name="assistant" options={{ title: "Ask TimeIQ", headerBackTitle: "Back" }} />
          <Stack.Screen name="clients" options={{ title: "Clients", headerBackTitle: "Account" }} />
          <Stack.Screen name="invoices/index" options={{ title: "Invoices", headerBackTitle: "Account" }} />
          <Stack.Screen name="invoices/[id]" options={{ title: "Invoice", headerBackTitle: "Invoices" }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  // Wait up to 3s for the faces; on failure or a slow load the app carries on in the system font.
  const [loaded, error] = useFonts(FONTS);
  const [late, setLate] = useState(false);
  // The saved Appearance choice is applied before the first screen, so a dark-mode user never sees a light flash.
  const [schemeReady, setSchemeReady] = useState(false);
  const [offline, setOffline] = useState(false);
  // Clerk loads once per provider and doesn't try again after failing offline. Another try takes a new provider,
  // and it only makes a new start if the old one is gone first.
  const [retrying, setRetrying] = useState(false);
  const retry = useCallback(() => setRetrying(true), []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the render without the provider has to happen
    if (retrying) setRetrying(false);
  }, [retrying]);
  useEffect(() => {
    appearanceReady.finally(() => setSchemeReady(true));
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 3000);
    return () => clearTimeout(id);
  }, []);
  if (((!loaded && !error) || !schemeReady) && !late) return null;
  // Decided once, so a load that lands after the timeout doesn't switch faces mid-session.
  if (!fonts.settled) Object.assign(fonts, { on: loaded, settled: true });
  if (retrying) return <Offline />;
  return (
    <ShareIntentProvider>
      <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
        <Routes offline={offline} setOffline={setOffline} retry={retry} />
      </ClerkProvider>
    </ShareIntentProvider>
  );
}

const styles = StyleSheet.create({
  offline: { flex: 1, justifyContent: "center", gap: 14, padding: 24, ...readable },
});
