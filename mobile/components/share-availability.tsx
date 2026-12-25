import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { WebView } from "react-native-webview";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { DateField } from "@/components/date-time-field";
import { Button, Card, Chips, Label, Notice, ToggleRow } from "@/components/ui";
import { ZonePicker } from "@/components/zone-picker";
import { useApi } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { getPref, setPref } from "@/lib/prefs";
import { useTheme } from "@/lib/theme";
import { dropAmPm, isoDate, trimHour, zoneDayStart, zoneName } from "@/lib/time";
import { useMe } from "@/lib/use-me";

// Ported from frontend/src/lib/availability-share.ts. The image is drawn by the website's own code on timeiq.app/share-image, in a hidden web view.
const IMAGE_THEMES = [
  { value: "classic", label: "Classic" },
  { value: "midnight", label: "Midnight" },
  { value: "ocean", label: "Ocean" },
  { value: "sunset", label: "Sunset" },
  { value: "lavender", label: "Lavender" },
];
interface FreeDay {
  date: string;
  windows: { start: string; end: string }[];
}
export interface AvailabilitySummary {
  timezone: string;
  username: string;
  days: FreeDay[];
}

const RANGES = [1, 3, 5, 7, 14];
const ZONES_KEY = "share-zones";

function isValidZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** "9–11 AM", "11 AM–1:30 PM". Built by hand because Hermes lacks formatRange. en-US like the website's English text: other people read this. */
function timeRange(start: Date, end: Date, zone: string): string {
  const fmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
  const one = (d: Date) => trimHour(fmt.format(d).replace(/[  ]/g, " "));
  const [a, b] = [one(start), one(end)];
  const bare = dropAmPm(a);
  // One am/pm for both ends when they share it; a 24-hour time has none to share.
  return bare !== a && a.slice(bare.length) === b.slice(dropAmPm(b).length) ? `${bare}–${b}` : `${a}–${b}`;
}

function dayKey(d: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function dayLabel(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

/** Windows grouped by calendar day in the primary zone. */
function groupByDay(summary: AvailabilitySummary, primary: string) {
  const groups = new Map<string, { key: string; label: string; windows: { start: Date; end: Date }[] }>();
  if (primary === summary.timezone) for (const d of summary.days) groups.set(d.date, { key: d.date, label: dayLabel(d.date), windows: [] });
  for (const d of summary.days) {
    for (const w of d.windows) {
      const start = new Date(w.start);
      const key = dayKey(start, primary);
      if (!groups.has(key)) groups.set(key, { key, label: dayLabel(key), windows: [] });
      groups.get(key)!.windows.push({ start, end: new Date(w.end) });
    }
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function buildText(summary: AvailabilitySummary, zones: string[], bookingUrl: string, includeEmptyDays: boolean): string {
  const [primary, ...others] = zones;
  const groups = groupByDay(summary, primary).filter((g) => includeEmptyDays || g.windows.length);
  // Name zones as of the first opening, so a week after a clock change says EST, not EDT.
  const ref = groups.find((g) => g.windows.length)?.windows[0].start ?? new Date();
  const lines: string[] = [];
  if (!groups.length) {
    lines.push("I'm fully booked for this stretch. Here's my booking link for later dates:");
  } else {
    lines.push(`Here's when I'm free (times in ${zones.map((z) => zoneName(z, ref)).join(" / ")}):`, "");
    for (const g of groups) {
      if (!g.windows.length) {
        lines.push(`${g.label}: no openings`);
        continue;
      }
      lines.push(g.label);
      for (const w of g.windows) {
        const parts = [primary, ...others].map((z) => `${timeRange(w.start, w.end, z)} ${zoneName(z, w.start)}`);
        lines.push(`  ${parts.join("  ·  ")}`);
      }
    }
    lines.push("", "Or grab a time directly:");
  }
  lines.push(bookingUrl);
  return lines.join("\n");
}

/**
 * "Share availability": a button that opens a sheet with your open times as paste-ready text.
 * `inline` shows the sheet's contents in place instead (the Availability screen on wide windows).
 */
export function ShareAvailability({ inline = false }: { inline?: boolean }) {
  const t = useTheme();
  const api = useApi();
  const me = useMe();
  const [sheetOpen, setOpen] = useState(false);
  // "/availability?share=…" (Siri's "Share my availability") opens the sheet, once for each new value.
  const { share } = useLocalSearchParams<{ share?: string }>();
  const [asked, setAsked] = useState<string>();
  if (share && share !== asked) {
    setAsked(share);
    setOpen(true);
  }
  const open = inline || sheetOpen;
  const [range, setRange] = useState<number | "custom">(7);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const customDays = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
  const validRange = range !== "custom" || (Boolean(startDate && endDate) && Number.isInteger(customDays) && customDays >= 1 && customDays <= 31);
  const [skipWeekends, setSkipWeekends] = useState(false);
  // "Next 7 days" without weekends means 7 weekdays: fetch enough calendar days to hold them (server max 31).
  const fetchDays = range !== "custom" && skipWeekends ? Math.min(31, range + 2 * Math.ceil(range / 5) + 2) : range;
  const query = range === "custom" ? `start_date=${startDate}&end_date=${endDate}` : `days=${fetchDays}`;
  const [loaded, setLoaded] = useState<{ query: string; data: AvailabilitySummary } | null>(null);
  const raw = validRange && loaded?.query === query ? loaded.data : null;
  // Days are calendar dates in the user's own zone, so noon UTC lands on the right weekday.
  const summary = useMemo(() => {
    if (!raw || !skipWeekends) return raw;
    const weekdays = raw.days.filter((d) => ![0, 6].includes(new Date(`${d.date}T12:00:00Z`).getUTCDay()));
    return { ...raw, days: range === "custom" ? weekdays : weekdays.slice(0, range) };
  }, [raw, skipWeekends, range]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [zones, setZones] = useState<string[]>([]);
  const [includeEmpty, setIncludeEmpty] = useState(false);
  const [picking, setPicking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imageTheme, setImageTheme] = useState("classic");
  // The preview is drawn whenever its inputs change; `for` says which inputs the shown PNG was drawn from.
  const [image, setImage] = useState<{ for: string; data: string; ratio: number } | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageTry, setImageTry] = useState(0);

  useEffect(() => {
    if (!open || !validRange) return;
    let cancelled = false;
    (async () => {
      try {
        const s = await api<AvailabilitySummary>(`/api/availability/summary?${query}`);
        if (cancelled) return;
        setLoaded({ query, data: s });
        setLoadError(null);
        // Your own zone first; anything you added last time comes back too.
        const raw = await getPref(ZONES_KEY);
        let saved: string[] | null = null;
        try {
          saved = raw ? (JSON.parse(raw) as string[]) : null;
        } catch {
          // A corrupt pref just means starting from your own zone.
        }
        if (cancelled) return;
        setZones((current) => {
          if (current.length) return current;
          return saved?.length && saved[0] === s.timezone && saved.every(isValidZone) ? saved : [s.timezone];
        });
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "Couldn't load your availability.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, query, validRange, attempt, api]);

  const text = useMemo(
    () => (summary && zones.length ? buildText(summary, zones, `${SITE_URL}/book/${summary.username}`, includeEmpty) : ""),
    [summary, zones, includeEmpty]
  );

  const imageJob = summary && zones.length ? JSON.stringify({ summary, zones, bookingUrl: `${SITE_URL}/book/${summary.username}`, theme: imageTheme }) : "";
  const imageReady = image?.for === imageJob;
  useEffect(() => {
    if (!open || !imageJob || imageReady) return;
    // The page can load without its script on a bad connection, and then nothing ever comes back.
    const timer = setTimeout(() => setImageError("Check your connection and try again."), 20_000);
    return () => clearTimeout(timer);
  }, [open, imageJob, imageReady, imageTry]);

  function receiveImage(job: string, data: string) {
    if (!data.startsWith("data:image/png;base64,")) return setImageError(data.replace(/^error:/, "") || "Couldn't draw the image.");
    setImageError(null);
    // Keep the old ratio until the new PNG reports its size, so the preview doesn't jump.
    setImage((prev) => ({ for: job, data, ratio: prev?.ratio ?? 1.6 }));
  }

  async function shareImage() {
    if (!image) return;
    const data = image.data;
    try {
      const file = new File(Paths.cache, "timeiq-availability.png");
      if (file.exists) file.delete();
      file.create();
      await file.write(data.slice("data:image/png;base64,".length), { encoding: "base64" });
      await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png" });
    } catch (e) {
      Alert.alert("Couldn't share the image", e instanceof Error ? e.message : "Try again.");
    }
  }

  function updateZones(next: string[]) {
    setZones(next);
    setPref(ZONES_KEY, JSON.stringify(next));
  }

  function chooseRange(v: number | "custom") {
    if (v === "custom" && !startDate) {
      const days = summary?.days;
      // The server counts "today" in the account's zone, which can be a day off the phone's.
      const zone = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      setStartDate(days?.length ? days[0].date : isoDate(new Date(), zone));
      setEndDate(days?.length ? days[days.length - 1].date : isoDate(zoneDayStart(new Date(), zone, 6), zone));
    }
    setRange(v);
    setLoadError(null);
  }

  async function copyText() {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const body = (
          <>
            <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>
              Your open times from every connected calendar, inside your working hours, ready to paste.
            </Text>

            <View>
              <Label>Next</Label>
              <Chips
                options={[...RANGES.map((n) => ({ value: n as number | "custom", label: `${n} ${n === 1 ? "day" : "days"}` })), { value: "custom", label: "Custom" }]}
                value={range}
                onChange={chooseRange}
              />
            </View>

            {range === "custom" && (
              <Card style={{ gap: 10 }}>
                <View style={styles.dateRow}>
                  <Text style={{ color: t.text, fontSize: 16 }}>Start</Text>
                  <DateField value={startDate} onChange={(v) => { setStartDate(v); setLoadError(null); }} />
                </View>
                <View style={styles.dateRow}>
                  <Text style={{ color: t.text, fontSize: 16 }}>End</Text>
                  <DateField value={endDate} minimum={startDate} onChange={(v) => { setEndDate(v); setLoadError(null); }} />
                </View>
                <Text style={{ color: validRange ? t.muted : t.danger, fontSize: 13 }}>Up to 31 days, including both dates, within the next 90 days.</Text>
              </Card>
            )}

            <View>
              <Label>Time zones</Label>
              <Card style={{ paddingVertical: 4 }}>
                {zones.map((z, i) => (
                  <View key={z} style={[styles.zone, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
                    <Text style={{ color: t.text, fontSize: 16, fontWeight: "600", minWidth: 48 }}>{zoneName(z)}</Text>
                    <Text style={{ color: t.muted, fontSize: 15, flex: 1 }} numberOfLines={1}>{z.replace(/_/g, " ")}</Text>
                    {i === 0 ? (
                      <Text style={{ color: t.muted, fontSize: 11, letterSpacing: 0.4 }}>MAIN</Text>
                    ) : (
                      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${z}`} hitSlop={10} onPress={() => updateZones(zones.filter((x) => x !== z))}>
                        <Ionicons name="close-circle" size={22} color={t.muted} />
                      </Pressable>
                    )}
                  </View>
                ))}
                <Pressable accessibilityRole="button" onPress={() => setPicking(true)} disabled={!zones.length} style={[styles.zone, zones.length > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border }]}>
                  <Ionicons name="add-circle-outline" size={22} color={t.primary} />
                  <Text style={{ color: t.primary, fontSize: 16, fontWeight: "600" }}>Add a time zone</Text>
                </Pressable>
              </Card>
            </View>

            {!validRange ? (
              <Notice tone="error">Choose a start and end date spanning 1 to 31 days, including both dates.</Notice>
            ) : loadError ? (
              <View style={{ gap: 10 }}>
                <Notice tone="error">{loadError}</Notice>
                <Button title="Try again" kind="secondary" onPress={() => { setLoadError(null); setAttempt((n) => n + 1); }} />
              </View>
            ) : !summary ? (
              <ActivityIndicator style={{ marginVertical: 32 }} />
            ) : (
              <>
                {imageJob !== "" && !imageReady && (
                  // Off screen: the page draws the website's image from what's injected and posts back a PNG. A new key reloads it for new inputs.
                  <WebView
                    key={`${imageTry}${imageJob}`}
                    style={styles.hidden}
                    source={{ uri: `${SITE_URL}/share-image` }}
                    injectedJavaScriptBeforeContentLoaded={`window.__TIQ_SHARE = ${imageJob}; true;`}
                    onMessage={(e) => receiveImage(imageJob, e.nativeEvent.data)}
                    onError={() => setImageError("Check your connection and try again.")}
                  />
                )}
                <Card style={{ paddingVertical: 4 }}>
                  <ToggleRow title="Skip weekends" value={skipWeekends} onChange={setSkipWeekends} />
                  <ToggleRow title="Show days with no openings" value={includeEmpty} onChange={setIncludeEmpty} />
                </Card>
                <View style={{ gap: 10 }}>
                  <Label>Image</Label>
                  <Chips options={IMAGE_THEMES} value={imageTheme} onChange={setImageTheme} />
                  {imageError && !imageReady ? (
                    <>
                      <Notice tone="error">{imageError}</Notice>
                      <Button title="Try again" kind="secondary" onPress={() => { setImageError(null); setImageTry((n) => n + 1); }} />
                    </>
                  ) : image ? (
                    <Image
                      source={{ uri: image.data }}
                      accessibilityLabel="Your availability as an image"
                      onLoad={(e) => {
                        const { width, height } = e.nativeEvent.source;
                        if (width && height) setImage((prev) => (prev && prev.data === image.data ? { ...prev, ratio: width / height } : prev));
                      }}
                      style={{ width: "100%", aspectRatio: image.ratio, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: t.border, opacity: imageReady ? 1 : 0.5 }}
                    />
                  ) : (
                    <ActivityIndicator style={{ marginVertical: 32 }} />
                  )}
                  <Button title="Share image" kind="secondary" disabled={!imageReady} icon={<Ionicons name="image-outline" size={18} color={t.text} />} onPress={shareImage} />
                </View>
                <View style={{ gap: 10 }}>
                  <Label>Text</Label>
                  <Card>
                    <Text selectable style={{ color: t.text, fontSize: 13, lineHeight: 20, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) }}>
                      {text}
                    </Text>
                  </Card>
                  <View style={styles.actions}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title={copied ? "Copied" : "Copy text"}
                        kind="secondary"
                        icon={<Ionicons name={copied ? "checkmark" : "copy-outline"} size={18} color={t.text} />}
                        onPress={copyText}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button title="Share text" icon={<Ionicons name="share-outline" size={18} color={t.primaryText} />} onPress={() => Share.share({ message: text })} />
                    </View>
                  </View>
                </View>
              </>
            )}
          </>
  );

  const picker = (
        <ZonePicker
          visible={picking}
          current=""
          home={zones[0]}
          onClose={() => setPicking(false)}
          onPick={(z) => {
            if (!zones.includes(z)) updateZones([...zones, z]);
            setPicking(false);
          }}
        />
  );

  if (inline)
    return (
      <View style={styles.inline}>
        <Text style={{ color: t.text, fontSize: 20, fontWeight: "700" }}>Share your availability</Text>
        {body}
        {picker}
      </View>
    );

  return (
    <>
      <Button title="Share availability" kind="secondary" icon={<Ionicons name="share-outline" size={18} color={t.text} />} onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "bottom"]}>
          <View style={styles.head}>
            <Text style={{ color: t.text, fontSize: 18, fontWeight: "700", flex: 1 }}>Share your availability</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityRole="button">
              <Text style={{ color: t.primary, fontSize: 16, fontWeight: "600" }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>{body}</ScrollView>
        </SafeAreaView>
        {picker}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  head: { flexDirection: "row", alignItems: "center", padding: 16 },
  body: { padding: 16, gap: 16, paddingBottom: 48 },
  inline: { gap: 16 },
  dateRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  zone: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50 },
  actions: { flexDirection: "row", gap: 10 },
});
