import * as Notifications from "expo-notifications";
import { type Href, useRouter } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi } from "@/lib/api";
import { pushToken } from "@/lib/push";
import { useTheme } from "@/lib/theme";
import { setSharedText } from "@/lib/shared-text";

export default function AppLayout() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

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

  // The system tab bar: a Liquid Glass bar that grows, shows its labels and follows your finger when you touch and hold it.
  // On an iPhone Duo iOS puts it in the status bar's side column, like the system apps, so pages run full height and
  // nothing sits across the fold; pages are padded by the side insets so they stop short of that column.
  const { left, right } = useSafeAreaInsets();
  const pad = { backgroundColor: t.bg, paddingLeft: left, paddingRight: right };
  return (
    <NativeTabs tintColor={t.text}>
      {TABS.map(({ name, title, sf, md }) => (
        <NativeTabs.Trigger key={name} name={name} contentStyle={pad}>
          <NativeTabs.Trigger.Icon sf={sf} md={md} />
          <NativeTabs.Trigger.Label>{title}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}

const TABS = [
  { name: "index", title: "Agenda", sf: "calendar", md: "calendar_month" },
  { name: "bookings", title: "Bookings", sf: "list.bullet", md: "list" },
  { name: "meetings", title: "Meetings", sf: { default: "person.2", selected: "person.2.fill" }, md: "group" },
  { name: "import", title: "Import", sf: { default: "envelope", selected: "envelope.fill" }, md: "mail" },
  { name: "account", title: "Account", sf: { default: "person.crop.circle", selected: "person.crop.circle.fill" }, md: "account_circle" },
] as const;
