import { useAuth } from "@clerk/expo";
import * as Calendar from "expo-calendar";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import DeviceCalendar, { type DeviceEvent } from "@/modules/device-calendar";
import { ApiError, type useApi } from "./api";
import { SCREENSHOT_MODE } from "./config";
import { getPref, setPref } from "./prefs";
import { onForget } from "./use-me";

/** Sharing the phone's own calendars works on iPhone and iPad. */
export const CAN_SHARE_CALENDARS = DeviceCalendar !== null && !SCREENSHOT_MODE;
export const THIS_DEVICE = Platform.OS === "ios" && Platform.isPad ? "iPad" : "iPhone";

type Api = ReturnType<typeof useApi>;
/** What this account shares from this phone, saved per account so the next person to sign in starts with nothing shared. */
type Choice = { deviceId: string; calendarIds: string[] };
export type Problem = "permission" | "missing" | null;

// The same span the server keeps for every calendar (SYNC_DAYS_BEHIND, SYNC_DAYS_AHEAD, MAX_OCCURRENCES).
const DAY = 86_400_000;
const DAYS_BEHIND = 14;
const DAYS_AHEAD = 90;
const MAX_EVENTS = 5000;
/** An unchanged calendar is sent again after this long, to move "last updated" on. */
const RESEND_AFTER = 5 * 60_000;

// The hosts the server accepts (_CALL_URL in calendar_sync.py), so no other link leaves the phone.
const CALL_URL =
  /https:\/\/(?:[\w-]+\.)*(?:zoom\.us|zoomgov\.com|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com|meet\.jit\.si|gotomeeting\.com|chime\.aws|around\.co|riverside\.fm|zcal\.co|cal\.com\/video|app\.livestorm\.co)[^\s<>"')\]]*/i;

const choiceKey = (userId: string) => `deviceCalendars.${userId}`;

export async function getChoice(userId: string): Promise<Choice | null> {
  const saved = await getPref(choiceKey(userId));
  return saved ? JSON.parse(saved) : null;
}

export const forgetChoice = (userId: string) => setPref(choiceKey(userId), "");

export const deviceCalendars = () => Calendar.getCalendars(Calendar.EntityTypes.EVENT);

/** Ask iOS for full calendar access; true once it's given. */
export async function askForCalendars(): Promise<boolean> {
  const { status, granted } = await Calendar.requestCalendarPermissions();
  // "Undetermined" after an answer is iOS running behind: see confirmAccess.
  if (status !== "undetermined") return granted;
  await DeviceCalendar!.confirmAccess();
  return (await Calendar.getCalendarPermissions()).granted;
}

/** The chosen calendars this phone still has; null without permission. */
async function present(choice: Choice): Promise<string[] | null> {
  if (!(await Calendar.getCalendarPermissions()).granted) return null;
  return (await deviceCalendars()).map((c) => c.id).filter((id) => choice.calendarIds.includes(id));
}

/** This phone's shared calendar, if any, what stops it updating, and whether iOS lets it update with TimeIQ closed. */
export async function deviceStatus(userId: string): Promise<{ deviceId: string; problem: Problem; background: boolean } | null> {
  const choice = CAN_SHARE_CALENDARS ? await getChoice(userId) : null;
  if (!choice) return null;
  const [found, background] = await Promise.all([present(choice), DeviceCalendar!.canUpdateInBackground()]);
  return { deviceId: choice.deviceId, problem: !found ? "permission" : found.length < choice.calendarIds.length ? "missing" : null, background };
}

function toUpload(e: DeviceEvent) {
  const link = e.texts.map((text) => CALL_URL.exec(text)?.[0].replace(/[.,;]+$/, "")).find(Boolean);
  return {
    uid: e.uid,
    title: e.title,
    starts_at: new Date(e.start).toISOString(),
    ends_at: new Date(Math.max(e.start, e.end)).toISOString(),
    is_all_day: e.allDay,
    meeting_url: link && link.length <= 1000 ? link : null,
  };
}

let last: { events: string; at: number } | null = null;
const listeners = new Set<() => void>();
export const onDeviceUpload = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
onForget(() => { last = null; });

async function upload(api: Api, userId: string, choice: Choice, { connect = false, force = false } = {}): Promise<void> {
  const now = Date.now();
  const found = await DeviceCalendar!.listEvents(choice.calendarIds, now - DAYS_BEHIND * DAY, now + DAYS_AHEAD * DAY);
  const events = found.slice(0, MAX_EVENTS).map(toUpload);
  const key = userId + JSON.stringify(events);
  if (!connect && !force && last?.events === key && now - last.at < RESEND_AFTER) return;
  await api(`/api/calendars/device/${choice.deviceId}`, {
    method: "PUT",
    // The server refuses the upload if the session it arrives with is another account's.
    body: JSON.stringify({ clerk_user_id: userId, name: Device.modelName ?? THIS_DEVICE, connect, events }),
  });
  last = { events: key, at: now };
}

// One upload at a time, so an older reading can't land after a newer one.
let queue: Promise<unknown> = Promise.resolve();
function inTurn(work: () => Promise<void>): Promise<void> {
  const run = queue.then(work).then(() => listeners.forEach((f) => f()));
  queue = run.catch(() => undefined);
  return run;
}

/** Share these calendars with this account, or change which ones are shared. */
export function shareCalendars(api: Api, userId: string, calendarIds: string[]): Promise<void> {
  return inTurn(async () => {
    const choice = { deviceId: (await getChoice(userId))?.deviceId ?? Crypto.randomUUID(), calendarIds };
    await upload(api, userId, choice, { connect: true });
    setPref(choiceKey(userId), JSON.stringify(choice));
  });
}

/** Send what the shared calendars show now. Does nothing when this account shares none, or can't read them. */
export function refreshDevice(api: Api, userId: string, force = false): Promise<void> {
  return inTurn(async () => {
    const choice = CAN_SHARE_CALENDARS ? await getChoice(userId) : null;
    // With every chosen calendar gone (an account signed out of the phone), the last upload keeps blocking.
    if (!choice || !(await present(choice))?.length) return;
    try {
      await upload(api, userId, choice, { force });
    } catch (e) {
      // Removed on the website or another phone: stop until it's shared again.
      if (!(e instanceof ApiError) || e.status !== 410) throw e;
      forgetChoice(userId);
    }
  });
}

/** While signed in: update on launch, on every return to the app, and a moment after a calendar changes. */
export function useDeviceCalendarSync(api: Api) {
  const { userId } = useAuth();
  useEffect(() => {
    if (!CAN_SHARE_CALENDARS || !userId) return;
    // Offline or refused: the next return to the app tries again.
    const refresh = () => void refreshDevice(api, userId).catch(() => undefined);
    let timer: ReturnType<typeof setTimeout>;
    const opened = async () => {
      refresh();
      if (await getChoice(userId)) DeviceCalendar?.refreshSources().catch(() => undefined);
    };
    opened();
    const app = AppState.addEventListener("change", (state) => { if (state === "active") opened(); });
    const changes = DeviceCalendar!.addListener("onChange", () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 3000);
    });
    return () => {
      clearTimeout(timer);
      app.remove();
      changes.remove();
    };
  }, [api, userId]);
}
