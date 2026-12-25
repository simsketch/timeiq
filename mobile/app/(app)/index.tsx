import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from "react-native";
import { Text } from "@/components/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { SetupChecklist } from "@/components/setup-checklist";
import { ShareAvailability } from "@/components/share-availability";
import { TipsPrompt } from "@/components/tips-prompt";
import { maybeAskForReview } from "@/lib/review";
import { block, Notice, useFold, useSplit } from "@/components/ui";
import { type CalItem, WeekCalendar, bookingItems, confirmMove, syncedItems } from "@/components/week-calendar";
import { type BillingStatus, type Booking, type CachedEvent, type EventType, useApi } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { colorFor, useTheme } from "@/lib/theme";
import { allDayIso, dayKey, fmt, nextHalfHour, timeOf, zoneDayStart, zoneTime } from "@/lib/time";
import { useMe } from "@/lib/use-me";

type Item =
  | { kind: "booking"; id: string; start: Date; end: Date; title: string; sub: string; color: string; pending: boolean }
  | { kind: "event"; id: string; start: Date; end: Date; title: string; sub: string; allDay: boolean };

type View_ = "list" | "calendar";
// The List / Calendar choice lasts for the app session.
let rememberedView: View_ = "list";
const rememberView = (v: View_) => {
  rememberedView = v;
};

export default function Agenda() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const me = useMe();
  const zone = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Wide windows (iPad, an unfolded Duo in landscape) show the list and the calendar side by side.
  const wide = useSplit();
  // On an unfolded Duo the side pane ends exactly at the fold.
  const fold = useFold();
  const [selected, setSelected] = useState(() => new Date());
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [events, setEvents] = useState<CachedEvent[]>([]);
  const [types, setTypes] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [stats, setStats] = useState<{ upcoming_bookings: number; total_event_types: number } | null>(null);
  // Calendars whose sync broke, so their events no longer block the booking page.
  const [broken, setBroken] = useState<string[]>([]);
  const [view, setViewState] = useState<View_>(rememberedView);
  const setView = (v: View_) => {
    rememberView(v);
    setViewState(v);
  };
  const calendarShown = wide || view === "calendar";
  // The instants the calendar shows, so its synced events load with it.
  const [calRange, setCalRange] = useState<{ start: number; end: number } | null>(null);
  const onRangeChange = useCallback(
    (start: Date, end: Date) => setCalRange((cur) => (cur && cur.start === start.getTime() && cur.end === end.getTime() ? cur : { start: start.getTime(), end: end.getTime() })),
    []
  );

  // The Monday-to-Sunday week around the selected day, in the account's zone.
  const weekDays = useMemo(() => {
    const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(fmt(selected, zone, { weekday: "short" }, "en-US"));
    return Array.from({ length: 7 }, (_, i) => zoneDayStart(selected, zone, i - weekday));
  }, [selected, zone]);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    // Only the newest request counts: a slow answer for another week must not replace this one.
    const mine = ++loadSeq.current;
    try {
      const range = calendarShown && calRange ? calRange : null;
      const start = range ? new Date(range.start) : weekDays[0];
      const end = range ? new Date(range.end) : zoneDayStart(weekDays[6], zone, 1);
      const q = `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`;
      // Out of free meetings the server still lists bookings but nothing else: show them, with its message above.
      const rest = Promise.all([api<CachedEvent[]>(`/api/calendars/cached-events?${q}`), api<EventType[]>("/api/event-types")]);
      rest.catch(() => undefined);
      const [confirmed, pending] = await Promise.all([api<Booking[]>("/api/bookings?status=confirmed"), api<Booking[]>("/api/bookings?status=pending_payment")]);
      api<BillingStatus>("/api/billing/status").then(setBilling).catch(() => undefined);
      api<typeof stats>("/api/dashboard/stats").then(setStats).catch(() => undefined);
      api<{ name: string; sync_status: string }[]>("/api/calendars")
        .then((cals) => setBroken(cals.filter((c) => c.sync_status === "broken").map((c) => c.name)))
        .catch(() => undefined);
      if (mine !== loadSeq.current) return;
      setBookings([...confirmed, ...pending]);
      maybeAskForReview(confirmed.length);
      const [cached, eventTypes] = await rest;
      if (mine !== loadSeq.current) return;
      setEvents(cached);
      setTypes(Object.fromEntries(eventTypes.map((e) => [String(e.id), e.name])));
      setError(null);
    } catch (e) {
      if (mine === loadSeq.current) setError(e instanceof Error ? e.message : "Couldn't load your agenda.");
    }
  }, [api, weekDays, zone, calendarShown, calRange]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const key = dayKey(selected, zone);
  const items: Item[] = [
    ...events
      .filter((e) => (e.is_all_day ? allDayIso(new Date(e.starts_at)) <= isoDay(key) && allDayIso(new Date(e.ends_at)) > isoDay(key) : dayKey(new Date(e.starts_at), zone) === key))
      .map((e): Item => ({
        kind: "event",
        id: e.id,
        start: new Date(e.starts_at),
        end: new Date(e.ends_at),
        title: e.title || "Busy",
        sub: e.source_name ?? "Calendar",
        allDay: e.is_all_day,
      })),
    ...bookings
      .filter((b) => dayKey(new Date(b.starts_at), zone) === key)
      .map((b): Item => ({
        kind: "booking",
        id: b.id,
        start: new Date(b.starts_at),
        end: new Date(b.ends_at),
        title: b.visitor_name,
        sub: types[String(b.event_type_id)] ?? "Booking",
        color: colorFor(String(b.event_type_id)),
        pending: b.status === "pending_payment",
      })),
  ].sort((a, b) => Number(b.kind === "event" && b.allDay) - Number(a.kind === "event" && a.allDay) || a.start.getTime() - b.start.getTime());

  const calItems = useMemo(() => [...syncedItems(events), ...bookingItems(bookings, types)], [events, bookings, types]);
  const today = dayKey(new Date(), zone);
  const bookingLink = me ? `${SITE_URL}/book/${me.username}` : null;

  const header = (
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.month, { color: t.muted }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{fmt(selected, zone, { month: "long", year: "numeric" })}</Text>
          <Text style={[styles.title, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {!wide && view === "calendar" ? "Calendar" : key === today ? "Today" : fmt(selected, zone, { weekday: "long", month: "short", day: "numeric" })}
          </Text>
        </View>
        {(wide || view === "list") && key !== today && (
          <Pressable onPress={() => setSelected(new Date())} hitSlop={8} style={[styles.pill, { borderColor: t.border }]}>
            <Text style={{ color: t.text, fontWeight: "600" }} maxFontSizeMultiplier={1.1}>Today</Text>
          </Pressable>
        )}
        {!wide && (
        <View style={[styles.viewToggle, { borderColor: t.border }]} accessibilityRole="radiogroup" accessibilityLabel="View">
          {(["list", "calendar"] as const).map((v) => {
            const on = view === v;
            return (
              <Pressable
                key={v}
                accessibilityRole="radio"
                accessibilityLabel={v === "list" ? "List" : "Calendar"}
                accessibilityState={{ checked: on }}
                onPress={() => setView(v)}
                hitSlop={4}
                style={[styles.viewBtn, on && { backgroundColor: t.text }]}
              >
                <Ionicons name={v === "list" ? "list" : "calendar-clear-outline"} size={17} color={on ? t.bg : t.muted} />
              </Pressable>
            );
          })}
        </View>
        )}
        <Pressable accessibilityLabel="Ask the assistant" onPress={() => router.push("/assistant")} hitSlop={8} style={[styles.iconBtn, { borderColor: t.border }]}>
          <Ionicons name="sparkles-outline" size={20} color={t.text} />
        </Pressable>
        {bookingLink && (
          <Pressable
            accessibilityLabel="Share your booking link"
            onPress={() => Share.share({ message: bookingLink, url: bookingLink })}
            hitSlop={8}
            style={[styles.iconBtn, { borderColor: t.border }]}
          >
            <Ionicons name="share-outline" size={20} color={t.text} />
          </Pressable>
        )}
      </View>
  );

  const ask = () => {
    const q = question.trim();
    setQuestion("");
    router.push(q ? { pathname: "/assistant", params: { q } } : "/assistant");
  };
  const chat = (
        <View style={[styles.ask, block(t)]}>
          <Ionicons name="sparkles-outline" size={18} color={t.muted} />
          <TextInput
            value={question}
            onChangeText={setQuestion}
            onSubmitEditing={ask}
            returnKeyType="send"
            placeholder={`What should we schedule${me?.name ? `, ${me.name.split(" ")[0]}` : ""}?`}
            placeholderTextColor={t.muted}
            style={{ flex: 1, color: t.text, fontSize: 16, paddingVertical: 10 }}
            accessibilityLabel="Ask TimeIQ"
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Send to Ask TimeIQ" onPress={ask} hitSlop={8} style={[styles.askSend, { backgroundColor: t.primary }]}>
            <Ionicons name="arrow-up" size={18} color={t.primaryText} />
          </Pressable>
        </View>
  );

  const banner = broken.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => router.push("/calendars")} style={styles.banner}>
          <Notice tone="error" maxScale={1.3}>
            {broken.length === 1 ? broken[0] : `${broken.length} calendars`} {broken.length === 1 ? "has" : "have"} stopped syncing, so new events there
            aren&apos;t blocking your booking page. Tap to fix it.
          </Notice>
        </Pressable>
  );

  const calendar = (
        // Stops above the glass tab bar: the grid scrolls inside its own frame, so hours under the bar could never be reached.
        <SafeAreaView edges={["bottom"]} style={[styles.calendar, wide && styles.calendarWide]}>
          {error && <Notice tone="warn">{error}</Notice>}
          <WeekCalendar
            items={calItems}
            zone={zone}
            date={selected}
            onDateChange={setSelected}
            onRangeChange={onRangeChange}
            onChanged={load}
            onSelect={(it: CalItem) => router.push({ pathname: "/booking/[id]", params: { id: it.id } })}
            onSlotPress={(start, minutes) => {
              const at = start.getTime() < Date.now() ? nextHalfHour() : start;
              router.push({ pathname: "/new-booking", params: { start: at.toISOString(), ...(minutes ? { minutes: String(minutes) } : {}) } });
            }}
            onMove={(it, start, shownZone) => confirmMove(api, it, start, shownZone, zone, load)}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
            hint="Nothing here yet. Tap a time to book it, or hold and drag to pick a length."
          />
        </SafeAreaView>
  );

  const list = (
      <>
      <View style={styles.week}>
        <Pressable accessibilityLabel="Previous week" onPress={() => setSelected(zoneDayStart(selected, zone, -7))} hitSlop={6}>
          <Ionicons name="chevron-back" size={22} color={t.muted} />
        </Pressable>
        {weekDays.map((d) => {
          const k = dayKey(d, zone);
          const on = k === key;
          const busy = bookings.some((b) => dayKey(new Date(b.starts_at), zone) === k);
          return (
            <Pressable
              key={k}
              accessibilityLabel={fmt(d, zone, { weekday: "long", month: "long", day: "numeric" })}
              accessibilityState={{ selected: on }}
              onPress={() => setSelected(d)}
              style={[styles.day, on && { backgroundColor: t.primary }]}
            >
              <Text style={[styles.dow, { color: on ? t.primaryText : t.muted }]} maxFontSizeMultiplier={1.3}>{fmt(d, zone, { weekday: "narrow" })}</Text>
              <Text style={[styles.dom, { color: on ? t.primaryText : k === today ? t.primary : t.text }]} maxFontSizeMultiplier={1.3}>{fmt(d, zone, { day: "numeric" })}</Text>
              <View style={[styles.dot, { backgroundColor: busy ? (on ? t.primaryText : t.primary) : "transparent" }]} />
            </Pressable>
          );
        })}
        <Pressable accessibilityLabel="Next week" onPress={() => setSelected(zoneDayStart(selected, zone, 7))} hitSlop={6}>
          <Ionicons name="chevron-forward" size={22} color={t.muted} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {error && <Notice tone="warn">{error}</Notice>}
        <TipsPrompt />
        <SetupChecklist />
        {stats && (
          <View style={styles.stats}>
            <Pressable accessibilityRole="button" onPress={() => router.push("/bookings")} style={({ pressed }) => [styles.stat, block(t), pressed && styles.pressed]}>
              <Text style={[styles.statNum, { color: t.text }]}>{stats.upcoming_bookings}</Text>
              <Text style={{ color: t.muted, fontSize: 13 }}>Upcoming bookings</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => router.push("/event-types")} style={({ pressed }) => [styles.stat, block(t), pressed && styles.pressed]}>
              <Text style={[styles.statNum, { color: t.text }]}>{stats.total_event_types}</Text>
              <Text style={{ color: t.muted, fontSize: 13 }}>Event types</Text>
            </Pressable>
          </View>
        )}
        <ShareAvailability />
        {/* Status only, no plans link: App Store rule 3.1.1 forbids pointing to web purchases outside the US. */}
        {billing?.enabled && billing.free_meetings_left != null && (
          <View style={[styles.free, { backgroundColor: t.tray }]}>
            <Text style={{ color: t.text, fontSize: 14, flex: 1 }}>
              {billing.free_meetings_left > 0
                ? `${billing.free_meetings_left} of ${billing.free_meetings} free meetings left`
                : "Free meetings used · booking link paused"}
            </Text>
          </View>
        )}
        {!error && items.length === 0 && (
          <View style={[styles.empty, { backgroundColor: t.tray }]}>
            <Ionicons name="sunny-outline" size={36} color={t.muted} />
            <Text style={[styles.emptyText, { color: t.muted }]}>Nothing on this day. Tap + to book a meeting.</Text>
          </View>
        )}
        {items.map((it) => {
          const allDay = it.kind === "event" && it.allDay;
          const row = (
            <View
              style={[
                styles.row,
                it.kind === "booking" ? block(t) : { borderColor: t.edge, borderStyle: "dashed" },
              ]}
            >
              <View style={[styles.bar, { backgroundColor: it.kind === "booking" ? it.color : t.busy }]} />
              <View style={styles.when}>
                {allDay ? (
                  <Text style={[styles.time, { color: t.muted }]}>All day</Text>
                ) : (
                  <>
                    <Text style={[styles.time, { color: it.kind === "booking" ? t.text : t.muted }]}>{timeOf(it.start, zone)}</Text>
                    <Text style={[styles.timeEnd, { color: t.muted }]}>{timeOf(it.end, zone)}</Text>
                  </>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={[styles.rowTitle, { color: it.kind === "booking" ? t.text : t.muted }]}>{it.title}</Text>
                <Text numberOfLines={1} style={[styles.rowSub, { color: t.muted }]}>
                  {it.sub}
                  {it.kind === "booking" && it.pending ? " · waiting for payment" : ""}
                </Text>
              </View>
              {it.kind === "booking" && <Ionicons name="chevron-forward" size={18} color={t.muted} />}
            </View>
          );
          return it.kind === "booking" ? (
            <Pressable key={it.id} onPress={() => router.push({ pathname: "/booking/[id]", params: { id: it.id } })}>
              {row}
            </Pressable>
          ) : (
            <View key={it.id} accessibilityLabel={`${it.title}, from your calendar`}>{row}</View>
          );
        })}
      </ScrollView>
      </>
  );

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: t.bg }}>
      {wide ? (
        <View style={styles.split}>
          <View style={[styles.side, { borderColor: t.border }, fold?.x ? { width: fold.x, flexShrink: 0 } : null]}>
            {header}
            {chat}
            {banner}
            {list}
          </View>
          {calendar}
        </View>
      ) : (
        <>
          {header}
          {chat}
          {banner}
          {view === "calendar" ? calendar : list}
        </>
      )}

      {/* Pages run under the glass tab bar; this layer's insets include the bar, so the button stays clear of it. */}
      <SafeAreaView edges={["bottom", "left", "right"]} mode="margin" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New booking"
          onPress={() => {
            // Default to 9 AM on a future selected day, or the next half hour today.
            const start = selected >= zoneDayStart(new Date(), zone, 1) ? zoneTime(selected, zone, 0, 9 * 60) : undefined; // wall-clock 9, also on a clock-change day
            router.push(start ? { pathname: "/new-booking", params: { start: start.toISOString() } } : "/new-booking");
          }}
          style={({ pressed }) => [styles.fab, { backgroundColor: t.brand, borderBottomColor: t.brandEdge }, pressed && { borderBottomWidth: 0, bottom: 20 }]}
        >
          <Ionicons name="add" size={30} color={t.brandText} />
        </Pressable>
      </SafeAreaView>
    </SafeAreaView>
  );
}

/** "11/02/2026" to "2026-11-02", to compare with all-day dates. */
function isoDay(key: string): string {
  const [m, d, y] = key.split("/");
  return `${y}-${m}-${d}`;
}

const styles = StyleSheet.create({
  ask: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 10, paddingLeft: 14, paddingRight: 6, borderRadius: 16 },
  askSend: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  calendar: { flex: 1, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 12, gap: 8 },
  calendarWide: { paddingHorizontal: 16, paddingTop: 12 },
  split: { flex: 1, flexDirection: "row" },
  side: { width: 380, borderRightWidth: StyleSheet.hairlineWidth },
  viewToggle: { flexDirection: "row", borderWidth: 1, borderRadius: 999, padding: 2 },
  viewBtn: { width: 34, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  free: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 },
  month: { fontSize: 14, fontWeight: "600" },
  title: { fontSize: 30, fontWeight: "800", letterSpacing: -0.5 },
  banner: { paddingHorizontal: 16, paddingBottom: 8 },
  stats: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, borderRadius: 16, padding: 14, gap: 2 },
  pressed: { borderBottomWidth: 1.5, marginTop: 2.5 },
  statNum: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  iconBtn: { borderWidth: 1, borderRadius: 999, width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  week: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingVertical: 10 },
  day: { alignItems: "center", width: 42, paddingVertical: 6, borderRadius: 14 },
  dow: { fontSize: 12, fontWeight: "600" },
  dom: { fontSize: 18, fontWeight: "700", marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 4 },
  list: { padding: 16, paddingBottom: 120, gap: 10 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 40, paddingHorizontal: 20, borderRadius: 18 },
  emptyText: { fontSize: 16, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, borderWidth: 1.5, padding: 14, overflow: "hidden" },
  bar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  when: { width: 72 },
  time: { fontSize: 15, fontWeight: "600" },
  timeEnd: { fontSize: 13, marginTop: 1 },
  rowTitle: { fontSize: 16, fontWeight: "600" },
  rowSub: { fontSize: 14, marginTop: 2 },
  // The screen's one tangerine call to action, a block that sinks onto its edge when pressed.
  fab: { position: "absolute", right: 20, bottom: 24, width: 60, height: 60, borderRadius: 18, borderBottomWidth: 4, alignItems: "center", justifyContent: "center" },
});
