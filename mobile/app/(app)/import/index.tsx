import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Text } from "@/components/text";
import { Button, Card, HINGE, KeyboardPad, Label, Notice, readable, useFold, useSplit } from "@/components/ui";
import { confirmAiConsent } from "@/lib/ai-consent";
import { useApi } from "@/lib/api";
import { SCREENSHOT_MODE } from "@/lib/config";
import { screenshotImport } from "@/lib/screenshot-fixtures";
import { useSharedText } from "@/lib/shared-text";
import { useTheme } from "@/lib/theme";
import { fmtDay } from "@/lib/invoicing";
import { fmt, timeOf } from "@/lib/time";
import { useMe } from "@/lib/use-me";

interface PastImport {
  id: string;
  sender: string | null;
  subject: string | null;
  status: string;
  event_count: number;
  error: string | null;
  created_at: string;
}

const STATUS: Record<string, string> = {
  processing: "Reading…",
  empty: "No schedule found",
  failed: "Error",
  rejected: "Not added",
  undone: "Undone",
  meeting: "Started a group meeting",
  meeting_reply: "Meeting reply",
  meeting_booked: "Booked a meeting",
  meeting_accepted: "Accepted a time",
  meeting_cancelled: "Cancelled a meeting",
  meeting_rescheduled: "Moved a meeting",
  meeting_error: "Meeting error",
  ignored: "Ignored",
  skipped: "Skipped",
};

interface ImportResult {
  id: string;
  status: string;
  name: string | null;
  events: { title: string; starts_at: string; ends_at: string; is_all_day: boolean; start_date: string | null }[];
}

export default function Import() {
  const t = useTheme();
  const api = useApi();
  const me = useMe();
  const zone = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [shared, clearShared] = useSharedText();
  // Wide windows: paste on the left, the forwarding address and past imports on the right.
  const wide = useSplit();
  // On an unfolded Duo the left column stops short of the fold and the right one starts past it (page padding 24).
  const fold = useFold();
  const [text, setText] = useState("");
  const [address, setAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState<"add" | "undo" | null>(null);
  const [result, setResult] = useState<ImportResult | null>(SCREENSHOT_MODE ? screenshotImport : null);
  const [error, setError] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const [history, setHistory] = useState<PastImport[]>([]);

  useEffect(() => {
    if (!shared) return;
    // Text shared from another app arrives from outside React, so it is copied in here once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(shared);
    setResult(null);
    clearShared();
  }, [shared, clearShared]);

  const loadInbox = useCallback(() => {
    api<{ address: string; imports: PastImport[] }>("/api/email-imports")
      .then((r) => {
        setAddress(r.address);
        setHistory(r.imports);
      })
      .catch(() => undefined);
  }, [api]);

  useFocusEffect(loadInbox);

  function undoPast(item: PastImport) {
    Alert.alert(`Undo "${item.subject || "this import"}"?`, `Removes the ${item.event_count} event${item.event_count === 1 ? "" : "s"} it added.`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Undo",
        style: "destructive",
        onPress: async () => {
          try {
            await api(`/api/email-imports/${item.id}/undo`, { method: "POST" });
            loadInbox();
          } catch (e) {
            Alert.alert("Couldn't undo", e instanceof Error ? e.message : "Try again.");
          }
        },
      },
    ]);
  }

  async function run() {
    if (!(await confirmAiConsent())) return;
    setBusy("add");
    setError(null);
    setUndone(false);
    try {
      const done = await api<ImportResult>("/api/email-imports/text", { method: "POST", body: JSON.stringify({ text }) });
      // Nothing found: keep what they pasted so they can fix it and try again.
      if (!done.events.length) return setError("No dates found in that text. Check it includes days and times, then try again.");
      setResult(done);
      setText("");
      loadInbox();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The import didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function undo() {
    if (!result) return;
    setBusy("undo");
    try {
      await api(`/api/email-imports/${result.id}/undo`, { method: "POST" });
      setUndone(true);
      loadInbox();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Undo didn't work.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <KeyboardPad style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.page, wide && styles.pageWide]} keyboardShouldPersistTaps="handled">
        {/* Keyed so a live switch (rotating or unfolding) lays the columns out from scratch; the paste box keeps its text in state. */}
        <View key={wide ? "cols" : "stack"} style={wide ? [styles.cols, fold?.x ? { gap: HINGE } : null] : styles.stack}>
        <View style={wide ? [styles.col, fold?.x ? { flex: 0, width: fold.x - 24 - HINGE / 2 } : null] : styles.stack}>
        <Text style={[styles.lead, { color: t.muted }]}>
          Paste a schedule (a team calendar, class times, an email) and the dates land on your TimeIQ calendar. You can also share text to TimeIQ from any app.
        </Text>
        <TextInput
          style={[styles.box, { borderColor: t.border, color: t.text, backgroundColor: t.card }]}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={"Soccer practice Tuesdays 5–6pm through Dec 15\nGame Saturday Nov 14, 9am at Riverside Park"}
          placeholderTextColor={t.muted}
          accessibilityLabel="Schedule text"
        />
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Button title="Paste" kind="secondary" onPress={async () => setText(await Clipboard.getStringAsync())} />
          </View>
          <View style={{ flex: 2 }}>
            <Button title="Add to my calendar" onPress={run} busy={busy === "add"} disabled={!text.trim() || !!busy} />
          </View>
        </View>
        {error && <Notice tone="error">{error}</Notice>}
        {result && (
          <Card style={{ gap: 10 }}>
            <Label>{undone ? "Removed" : `Added ${result.events.length} event${result.events.length === 1 ? "" : "s"}`}</Label>
            {result.events.slice(0, 12).map((e, i) => {
              const s = new Date(e.starts_at);
              return (
                <View key={i} style={{ opacity: undone ? 0.4 : 1 }}>
                  <Text style={{ color: t.text, fontSize: 16, fontWeight: "600" }}>{e.title}</Text>
                  <Text style={{ color: t.muted, fontSize: 14 }}>
                    {e.is_all_day ? fmtDay(e.start_date!, { weekday: "short", month: "short", day: "numeric" }) : fmt(s, zone, { weekday: "short", month: "short", day: "numeric" })}
                    {e.is_all_day ? " · all day" : ` · ${timeOf(s, zone)}`}
                  </Text>
                </View>
              );
            })}
            {result.events.length > 12 && <Text style={{ color: t.muted }}>and {result.events.length - 12} more</Text>}
            {!undone && result.events.length > 0 && <Button title="Undo" kind="secondary" onPress={undo} busy={busy === "undo"} disabled={!!busy} />}
          </Card>
        )}
        </View>
        <View style={wide ? styles.col : styles.stack}>
        {address && (
          <Card>
            <Label>Or forward it</Label>
            <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>
              Forward any schedule email to{" "}
              <Text style={{ color: t.primary, fontWeight: "600" }} onPress={() => Clipboard.setStringAsync(address)} selectable>
                {address}
              </Text>{" "}
              and it lands here too. Tap the address to copy it.
            </Text>
            <Text
              accessibilityRole="button"
              style={{ color: t.danger, fontWeight: "600", marginTop: 12 }}
              onPress={() =>
                Alert.alert("Get a new address?", "The old address stops working, so update any forwarding rules that use it.", [
                  { text: "Keep this one", style: "cancel" },
                  {
                    text: "New address",
                    style: "destructive",
                    onPress: () =>
                      api<{ address: string }>("/api/email-imports/address", { method: "POST" })
                        .then((r) => setAddress(r.address))
                        .catch((e) => Alert.alert("Couldn't change the address", e instanceof Error ? e.message : "Try again.")),
                  },
                ])
              }
            >
              Get a new address
            </Text>
          </Card>
        )}
        {history.length > 0 && (
          <View style={{ gap: 8 }}>
            <Label>Recent</Label>
            <Card style={{ gap: 14 }}>
              {history.slice(0, 20).map((item) => (
                <View key={item.id} style={styles.past}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.text, fontSize: 15, fontWeight: "600" }} numberOfLines={1}>{item.subject || "Pasted text"}</Text>
                    <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }} numberOfLines={2}>
                      {fmt(new Date(item.created_at), zone, { month: "short", day: "numeric" })}
                      {" · "}
                      {item.status === "imported" ? `${item.event_count} added` : STATUS[item.status] ?? item.status}
                      {item.status === "rejected" && item.error ? ` · ${item.error}` : ""}
                    </Text>
                  </View>
                  {item.status === "imported" && (
                    <Pressable hitSlop={8} onPress={() => undoPast(item)}>
                      <Text style={{ color: t.primary, fontWeight: "600" }}>Undo</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </Card>
          </View>
        )}
        </View>
        </View>
      </ScrollView>
    </KeyboardPad>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 48, ...readable },
  pageWide: { maxWidth: 1160, padding: 24 },
  stack: { gap: 14 },
  cols: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
  col: { flex: 1, gap: 14 },
  lead: { fontSize: 15, lineHeight: 21 },
  box: { minHeight: 160, borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 16, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: 10 },
  past: { flexDirection: "row", alignItems: "center", gap: 12 },
});
