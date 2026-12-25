import { ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Stack } from "expo-router";
import { ShareIntentProvider } from "expo-share-intent";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useState } from "react";
import { AppState, LogBox, useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

function Routes() {
  const auth = useAuth();
  const isLoaded = SCREENSHOT_MODE || auth.isLoaded;
  const isSignedIn = SCREENSHOT_MODE || auth.isSignedIn;
  const t = useTheme();
  // Side insets are zero on phones and iPad; an unfolded iPhone Duo in landscape puts the status bar on the right.
  const insets = useSafeAreaInsets();
  const bar = useColorScheme() === "dark" ? "light" : "dark";
  useEffect(() => {
    if (isLoaded) SplashScreen.hideAsync().catch(() => undefined);
  }, [isLoaded]);
  // A session can end without the Sign out button (expired, or ended from another device): the next account must not get this one's profile.
  useEffect(() => {
    if (SCREENSHOT_MODE || !auth.isLoaded || auth.isSignedIn) return;
    forgetMe();
    releasePush();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") releasePush(); });
    return () => sub.remove();
  }, [auth.isLoaded, auth.isSignedIn]);
  if (!isLoaded) return null;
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
          <Stack.Screen name="new-booking" options={{ title: "New booking", presentation: "modal" }} />
          <Stack.Screen name="calendars" options={{ title: "Calendars", headerBackTitle: "Account" }} />
          <Stack.Screen name="device-calendars" options={{ title: `Calendars on this ${THIS_DEVICE}`, presentation: "modal" }} />
          <Stack.Screen name="availability" options={{ title: "Availability", headerBackTitle: "Account" }} />
          <Stack.Screen name="event-types" options={{ title: "Event types", headerBackTitle: "Account" }} />
          <Stack.Screen name="settings" options={{ title: "Settings", headerBackTitle: "Account" }} />
          <Stack.Screen name="email-addresses" options={{ title: "Linked emails", headerBackTitle: "Settings" }} />
          <Stack.Screen name="api-tokens" options={{ title: "AI assistants and API", headerBackTitle: "Settings" }} />
          <Stack.Screen name="new-meeting" options={{ title: "Find a time", presentation: "modal" }} />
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
  useEffect(() => {
    appearanceReady.finally(() => setSchemeReady(true));
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 3000);
    return () => clearTimeout(id);
  }, []);
  // Started by iOS in the background: lib/background.ts does the work, and the screens wait until someone opens the app.
  // Mounted there, a sign-in check that failed offline would leave the app on its splash screen.
  const [opened, setOpened] = useState(AppState.currentState !== "background");
  useEffect(() => {
    if (opened) return;
    const check = () => { if (AppState.currentState !== "background") setOpened(true); };
    const sub = AppState.addEventListener("change", check);
    check();
    return () => sub.remove();
  }, [opened]);
  if (!opened || (((!loaded && !error) || !schemeReady) && !late)) return null;
  // Decided once, so a load that lands after the timeout doesn't switch faces mid-session.
  if (!fonts.settled) Object.assign(fonts, { on: loaded, settled: true });
  return (
    <ShareIntentProvider>
      <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
        <Routes />
      </ClerkProvider>
    </ShareIntentProvider>
  );
}
