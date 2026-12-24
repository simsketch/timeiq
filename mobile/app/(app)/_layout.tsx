import * as Notifications from "expo-notifications";
import { type Href, useRouter } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect } from "react";
import { AppState } from "react-native";
import { onChanged, useApi } from "@/lib/api";
import { useDeviceCalendarSync } from "@/lib/device-calendars";
import { registerPush } from "@/lib/push";
import { useTheme } from "@/lib/theme";
import { setSharedText } from "@/lib/shared-text";
import { saveWidgets, widgets } from "@/lib/widget-snapshot";

// The system keeps the last tapped notification for the whole run, so signing out and in again would open it a second time.
let openedNotification: string | null = null;

export default function AppLayout() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();

  // Register this phone for booking notifications.
  useEffect(() => {
    registerPush(api).catch(() => undefined);
  }, [api]);

  useDeviceCalendarSync(api);

  // Tapping a notification opens its booking, or the screen a tip is about.
  useEffect(() => {
    const open = (r: Notifications.NotificationResponse | null) => {
      if (!r || r.notification.request.identifier === openedNotification) return;
      openedNotification = r.notification.request.identifier;
      const data = r.notification.request.content.data;
      const id = data?.booking_id;
      if (typeof id === "string") router.push({ pathname: "/booking/[id]", params: { id } });
      else if (typeof data?.path === "string" && data.path.startsWith("/")) router.navigate(data.path as Href);
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [router]);

  // Keep the Home Screen widgets and Siri current: on opening the app, after any change, and when a booking notification arrives.
  useEffect(() => {
    const save = (ifOlderThan?: number) => saveWidgets(api, ifOlderThan).catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(save, 1500); // several changes in a row make one save
    };
    soon(); // after the first screen has loaded
    const offChanged = onChanged(soon);
    const active = AppState.addEventListener("change", (state) => { if (state === "active") save(5 * 60_000); });
    const received = Notifications.addNotificationReceivedListener(soon);
    return () => {
      clearTimeout(timer);
      offChanged();
      active.remove();
      received.remove();
    };
  }, [api]);

  // "Share my availability" said to Siri or run from Shortcuts opens the share sheet.
  useEffect(() => {
    const open = () => {
      const link = widgets?.takeLink();
      if (link) router.navigate(link as Href);
    };
    open();
    const sub = widgets?.addListener("onLink", open);
    return () => sub?.remove();
  }, [router]);

  // Text shared from another app ("Share → TimeIQ") goes to Import.
  useEffect(() => {
    if (!hasShareIntent) return;
    // `text` already holds the link: the library only copies it out into webUrl.
    const text = (shareIntent.text || shareIntent.webUrl || "").trim();
    if (text) {
      setSharedText(text);
      router.navigate("/import");
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, router]);

  // The system tab bar: a Liquid Glass bar that grows, shows its labels and follows your finger when you touch and hold it.
  // On an iPhone Duo iOS puts it in the status bar's side column, like the system apps, so pages run full height and
  // nothing sits across the fold. Each tab pads its own page by the side insets measured inside the tab: in Split View
  // the bar takes a column the window's own insets don't include.
  return (
    <NativeTabs tintColor={t.text}>
      {TABS.map(({ name, title, sf, md }) => (
        <NativeTabs.Trigger key={name} name={name} contentStyle={{ backgroundColor: t.bg }}>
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
