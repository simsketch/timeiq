import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { type Href, Tabs, useRouter } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useFold } from "@/components/ui";
import { useApi } from "@/lib/api";
import { pushToken } from "@/lib/push";
import { face, useTheme } from "@/lib/theme";
import { setSharedText } from "@/lib/shared-text";

export default function AppLayout() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const fold = useFold();

  // Register this phone for booking notifications.
  useEffect(() => {
    pushToken()
      .then((token) => token && api("/api/me/push-devices", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS }) }))
      .catch(() => undefined);
  }, [api]);

  // Tapping a notification opens its booking, or the screen a tip is about.
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      const data = r?.notification.request.content.data;
      const id = data?.booking_id;
      if (typeof id === "string") router.push({ pathname: "/booking/[id]", params: { id } });
      else if (typeof data?.path === "string" && data.path.startsWith("/")) router.navigate(data.path as Href);
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [router]);

  // Text shared from another app ("Share → TimeIQ") goes to Import.
  useEffect(() => {
    if (!hasShareIntent) return;
    const text = [shareIntent.text, shareIntent.webUrl].filter(Boolean).join("\n").trim();
    if (text) {
      setSharedText(text);
      router.navigate("/import");
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, router]);

  // Held like a book, the bottom bar would sit across both halves; a side rail keeps it off the fold.
  const rail = !!fold?.x;
  return (
    <Tabs
      // The root stack already pads by the side insets (an iPhone Duo's status bar sits on one side), so don't pad twice.
      safeAreaInsets={{ left: 0, right: 0 }}
      screenOptions={() => ({
        tabBarActiveTintColor: t.text,
        tabBarInactiveTintColor: t.muted,
        tabBarPosition: rail ? "right" : "bottom",
        tabBarVariant: rail ? "material" : "uikit",
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600", fontFamily: face(600) },
        // The page's grey, so the bar runs on under the Duo's side status bar without a seam.
        tabBarStyle: {
          backgroundColor: t.bg,
          borderTopColor: t.border,
          ...(rail && { borderLeftColor: t.border, paddingHorizontal: 8 }),
        },
        headerStyle: { backgroundColor: t.bg },
        headerTitleStyle: { color: t.text, fontFamily: face(700, true) },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: t.bg },
      })}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Agenda", headerShown: false, tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="bookings"
        options={{ title: "Bookings", tabBarIcon: ({ color, size }) => <Ionicons name="list-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="meetings"
        options={{ title: "Meetings", tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="import"
        options={{ title: "Import", tabBarIcon: ({ color, size }) => <Ionicons name="mail-unread-outline" color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="account"
        options={{ title: "Account", tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" color={color as string} size={size} /> }}
      />
    </Tabs>
  );
}
