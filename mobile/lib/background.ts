import { getClerkInstance } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import * as BackgroundTask from "expo-background-task";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { type ReactNode, useEffect, useState } from "react";
import { AppRegistry, AppState, Platform } from "react-native";
import DeviceCalendar from "@/modules/device-calendar";
import { apiFor } from "./api";
import { CLERK_PUBLISHABLE_KEY, SCREENSHOT_MODE } from "./config";
import { refreshDevice } from "./device-calendars";
import { releasePush } from "./push";
import { forgetMe } from "./use-me";
import { saveWidgets } from "./widget-snapshot";

// Updating the widgets and the shared calendars while the app is closed. index.js loads this before the screens,
// because iOS can start the app in the background without showing any.
// Two triggers, both up to iOS: a silent push (services/push.py) and iOS's own background time.
// Neither runs with Background App Refresh off, in Low Power Mode, or after the app is swiped away.

/** iOS gives a silent push 30 seconds, part of which goes to starting the app, and wakes an app that overruns less often. */
const TIME_LIMIT = 20_000;
/** Where Clerk keeps the signed-in client in the keychain. */
const CLIENT_KEY = "__clerk_client_jwt";

function clerkInstance() {
  try {
    return getClerkInstance(); // the running app's own, with its token cache
  } catch {
    return getClerkInstance({ publishableKey: CLERK_PUBLISHABLE_KEY, tokenCache });
  }
}

async function update(): Promise<void> {
  // Throws until the phone is first unlocked after a restart: nothing saved can be read before that.
  if (!(await tokenCache?.getToken(CLIENT_KEY))) return;
  const clerk = clerkInstance();
  // Throws offline, which says nothing about being signed in.
  if (!clerk.loaded) await clerk.load({ standardBrowser: false, experimental: { runtimeEnvironment: "headless" } });
  const session = clerk.session;
  if (!session) {
    // Ended elsewhere, or expired: this phone stops showing and getting anything for that account.
    forgetMe();
    await releasePush();
    return;
  }
  // Tied to the account signed in now, so a switch part-way can't mix two accounts.
  const api = apiFor(async (options) => {
    const token = await session.getToken(options);
    if (!token) throw new Error("The session has ended");
    return token;
  });
  await DeviceCalendar?.refreshSources().catch(() => undefined);
  // Before the widgets, whose open times depend on it; they can still update if it fails.
  const sent = await refreshDevice(api, session.user.id).then(() => null, (e: unknown) => e ?? new Error());
  if (clerk.session?.id !== session.id) return;
  await saveWidgets(api);
  if (sent) throw sent;
}

async function run(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Out of time")), TIME_LIMIT); });
  try {
    await Promise.race([update(), late]);
    return true;
  } catch {
    return false; // what was saved before stays, with its time
  } finally {
    clearTimeout(timer);
  }
}

/** Started by iOS in the background, the screens wait until someone opens the app. Mounted there, they would repeat all of
 * this, and a sign-in check that failed offline would leave the app on its splash screen. The router waits too, so the
 * link of a tapped widget is still its first screen. */
function WhenOpened({ children }: { children?: ReactNode }) {
  const [opened, setOpened] = useState(AppState.currentState !== "background");
  useEffect(() => {
    if (opened) return;
    const check = () => { if (AppState.currentState !== "background") setOpened(true); };
    const sub = AppState.addEventListener("change", check);
    check();
    return () => sub.remove();
  }, [opened]);
  return opened ? children : null;
}

if (Platform.OS === "ios" && !SCREENSHOT_MODE) {
  AppRegistry.setWrapperComponentProvider(() => WhenOpened);

  const { NewData, Failed } = Notifications.BackgroundNotificationTaskResult;
  TaskManager.defineTask("silent-push", async () => ((await run()) ? NewData : Failed));
  Notifications.registerTaskAsync("silent-push").catch(() => undefined);

  const { Success, Failed: TaskFailed } = BackgroundTask.BackgroundTaskResult;
  TaskManager.defineTask("background-refresh", async () => ((await run()) ? Success : TaskFailed));
  // At most every two hours; iOS decides, often overnight. Simulators don't have it.
  BackgroundTask.registerTaskAsync("background-refresh", { minimumInterval: 120 }).catch(() => undefined);
}
