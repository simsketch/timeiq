import { useAuth } from "@clerk/expo";
import * as Calendar from "expo-calendar";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, ScrollView, StyleSheet } from "react-native";
import { Text } from "@/components/text";
import { Button, Card, Notice, ToggleRow, readable } from "@/components/ui";
import { type CalendarSource, useApi } from "@/lib/api";
import { SCREENSHOT_MODE } from "@/lib/config";
import { THIS_DEVICE, askForCalendars, deviceCalendars, getChoice, shareCalendars } from "@/lib/device-calendars";
import { screenshotDeviceCalendars } from "@/lib/screenshot-fixtures";
import { useTheme } from "@/lib/theme";

type Item = { id: string; title: string; account: string; direct: boolean };

/** Pick which of this phone's calendars block booking times. */
export default function DeviceCalendars() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const { userId } = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (SCREENSHOT_MODE) {
      setItems(screenshotDeviceCalendars);
      setOn(new Set(screenshotDeviceCalendars.filter((c) => c.busy && !c.direct).map((c) => c.id)));
      return;
    }
    if (!userId) return;
    // iOS asks once; after that this answers straight away.
    const granted = await askForCalendars();
    setDenied(!granted);
    if (!granted) return;
    const [calendars, choice, sources] = await Promise.all([deviceCalendars(), getChoice(userId), api<CalendarSource[]>("/api/calendars").catch(() => [])]);
    // A directly connected Google calendar is named after its address, and so is it on the phone.
    const direct = new Set(sources.filter((s) => s.type === "google").map((s) => s.name.toLowerCase()));
    const found = calendars.map((c) => ({
      id: c.id,
      title: c.title,
      account: c.source?.name ?? "",
      direct: direct.has(c.title.toLowerCase()),
      // Holidays, birthdays and TimeIQ's own feed would block whole days or repeat other calendars.
      busy: c.type !== Calendar.CalendarType.BIRTHDAYS && c.type !== Calendar.CalendarType.SUBSCRIBED,
    }));
    setItems(found);
    const kept = found.filter((c) => choice?.calendarIds.includes(c.id));
    setOn(new Set((kept.length ? kept : found.filter((c) => c.busy && !c.direct)).map((c) => c.id)));
  }, [api, userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after iOS answers
    load().catch(() => setDenied(true));
  }, [load]);

  useEffect(() => {
    if (!denied) return;
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") load().catch(() => undefined); });
    return () => sub.remove();
  }, [denied, load]);

  async function share() {
    if (!userId) return;
    setBusy(true);
    try {
      await shareCalendars(api, userId, [...on]);
      router.back();
    } catch (e) {
      Alert.alert("Not connected", e instanceof Error ? e.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      {denied ? (
        <>
          <Notice tone="warn">
            TimeIQ can&apos;t read the calendars on this {THIS_DEVICE}. In Settings, tap Calendars and choose Full Access. Then come back here.
          </Notice>
          <Button title="Open Settings" onPress={() => Linking.openSettings()} />
        </>
      ) : !items ? (
        <ActivityIndicator style={{ marginTop: 24 }} />
      ) : (
        <>
          <Text style={{ color: t.text, fontSize: 16, lineHeight: 23 }}>Busy times in the calendars you pick can&apos;t be booked.</Text>
          {items.length ? (
            <Card style={{ paddingVertical: 6 }}>
              {items.map((c) => (
                <ToggleRow key={c.id} title={c.title} detail={c.direct ? `${c.account} · already connected directly` : c.account} value={on.has(c.id)}
                  onChange={(v) => setOn((cur) => { const next = new Set(cur); if (v) next.add(c.id); else next.delete(c.id); return next; })} />
              ))}
            </Card>
          ) : (
            <Notice>There are no calendars on this {THIS_DEVICE} yet. Add an account in Settings, under Calendar.</Notice>
          )}
          <Button kind="cta" title={on.size === 1 ? "Use 1 calendar" : `Use ${on.size} calendars`} busy={busy} disabled={!on.size} onPress={share} />
          <Text style={[styles.small, { color: t.muted }]}>
            They update while you use TimeIQ on this {THIS_DEVICE}, and in the background when iOS allows it. That can take hours, and it stops if you swipe TimeIQ away, so a new event can be booked over until the next update. For live updates, connect Google or Outlook directly as well.
          </Text>
          <Text style={[styles.small, { color: t.muted }]}>
            TimeIQ gets each event&apos;s title, times and video call link, from two weeks back to 90 days ahead. Notes, guests and places stay on your {THIS_DEVICE}.
          </Text>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 48, ...readable },
  small: { fontSize: 13, lineHeight: 18 },
});
