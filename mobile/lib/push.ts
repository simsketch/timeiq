import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { apiRequest } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let releasing: Promise<void> | null = null;

/** Signed out: stop this phone getting the last account's notifications. Needs no session, and a
 * failure (offline) clears `releasing` so the next call tries again. */
export function releasePush(): Promise<void> {
  releasing ??= pushToken(false)
    .then(async (token) => {
      if (token) await apiRequest(null, "/api/me/push-devices/remove", { method: "POST", body: JSON.stringify({ token }) });
      else releasing = null;
    })
    .catch(() => { releasing = null; });
  return releasing;
}

/** Register this phone, after any release still in flight so that can't undo it. */
export async function registerPush(api: (path: string, init?: RequestInit) => Promise<unknown>): Promise<void> {
  await releasing;
  releasing = null;
  const token = await pushToken();
  if (token) await api("/api/me/push-devices", { method: "POST", body: JSON.stringify({ token, platform: Platform.OS }) });
}

/** This phone's Expo push token, asking once for permission unless `ask` is false, or null
 * (simulator, permission denied, no EAS project, or Android without Firebase). */
async function pushToken(ask = true): Promise<string | null> {
  if (!Device.isDevice) return null;
  if (Platform.OS === "android") {
    // Android push needs FCM (android.googleServicesFile in app.json); without it, don't prompt.
    if (!Constants.expoConfig?.android?.googleServicesFile) return null;
    await Notifications.setNotificationChannelAsync("default", {
      name: "Bookings",
      // eslint-disable-next-line import/namespace -- exported via `export *` from a .types module the plugin doesn't follow
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && ask) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}
