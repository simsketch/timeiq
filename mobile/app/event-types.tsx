import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Switch, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/text";
import { BookingBrandingCard } from "@/components/booking-branding-card";
import { Button, Card, Chips, HINGE, Input, Label, Notice, ToggleRow, readable, useFold, useWide } from "@/components/ui";
import { type EventType, useApi } from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { dotDecimal } from "@/lib/invoicing";
import { colorFor, type Theme, useTheme } from "@/lib/theme";
import { LOCALE } from "@/lib/time";
import { useMe } from "@/lib/use-me";

const LENGTHS = [15, 30, 45, 60, 90];
const COLORS = ["#3B82F6", "#EF4444", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"];
const CURRENCIES = ["usd", "eur", "gbp", "cad", "aud", "nzd", "chf", "sgd", "hkd"];
const REMINDERS = [{ value: 1440, label: "1 day before" }, { value: 60, label: "1 hour before" }, { value: 15, label: "15 min before" }];

type Draft = {
  id: string | null;
  name: string;
  duration: number;
  location: string;
  description: string;
  color: string;
  buffer_time: number;
  max_bookings_per_day: number | null;
  min_notice_minutes: number;
  max_days_ahead: number | null;
  reminder_minutes: number[];
  remind_host: boolean;
  collect_phone: boolean;
  require_phone: boolean;
  collect_company: boolean;
  require_company: boolean;
  collect_url: boolean;
  require_url: boolean;
  price: string;
  currency: string;
};

function draftOf(e?: EventType): Draft {
  return {
    id: e ? String(e.id) : null,
    name: e?.name ?? "",
    duration: e?.duration ?? 30,
    location: e?.location ?? "",
    description: e?.description ?? "",
    color: e?.color ?? COLORS[0],
    buffer_time: e?.buffer_time ?? 0,
    max_bookings_per_day: e?.max_bookings_per_day ?? null,
    min_notice_minutes: e?.min_notice_minutes ?? 0,
    max_days_ahead: e?.max_days_ahead ?? null,
    reminder_minutes: e?.reminder_minutes ?? [1440],
    remind_host: e?.remind_host ?? false,
    collect_phone: e?.collect_phone ?? false,
    require_phone: e?.require_phone ?? false,
    collect_company: e?.collect_company ?? false,
    require_company: e?.require_company ?? false,
    collect_url: e?.collect_url ?? false,
    require_url: e?.require_url ?? false,
    price: e?.price_cents ? (e.price_cents / 100).toFixed(2) : "",
    currency: e?.currency ?? "usd",
  };
}

export default function EventTypes() {
  const t = useTheme();
  const api = useApi();
  const me = useMe();
  // Wide windows lay the cards out in a grid: 3 columns from 900pt, else 2.
  const wide = useWide();
  const cols = useWindowDimensions().width >= 900 ? 3 : 2;
  // An unfolded Duo held like a book gets two columns, one each side of the fold (the page pads 24, the grid bleeds 6).
  const fold = useFold();
  const cell = (i: number) =>
    fold?.x
      ? i % 2 ? { flex: 1, paddingLeft: HINGE / 2 } : { width: fold.x - 18, paddingRight: HINGE / 2 }
      : { width: `${100 / cols}%` as const };
  const [types, setTypes] = useState<EventType[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [payments, setPayments] = useState<"ready" | "needs_setup" | "off" | null>(null);
  const [connect, setConnect] = useState<{ status: string; charges_enabled: boolean; payouts_enabled: boolean } | null>(null);

  const [country, setCountry] = useState(/^en-([A-Z]{2})\b/.exec(LOCALE)?.[1] ?? "US");

  const load = useCallback(async () => {
    try {
      setTypes(await api<EventType[]>("/api/event-types"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your event types.");
    }
  }, [api]);

  useFocusEffect(
    useCallback(() => {
      load();
      api<{ enabled: boolean; status: string; charges_enabled: boolean; payouts_enabled: boolean }>("/api/connect/status")
        .then((c) => {
          setConnect(c.enabled ? c : null);
          setPayments(!c.enabled ? "off" : c.status === "ready" ? "ready" : "needs_setup");
        })
        .catch(() => setPayments("off"));
    }, [load, api])
  );

  async function openStripe() {
    try {
      const { url } = await api<{ url: string }>("/api/connect/dashboard", { method: "POST" });
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      Alert.alert("Couldn't open Stripe", e instanceof Error ? e.message : "Try again.");
    }
  }

  async function setUpPayments() {
    if (!/^[A-Z]{2}$/.test(country)) return Alert.alert("Check the country", "Enter its two-letter code, such as US, GB or DE.");
    try {
      const { url } = await api<{ url: string }>("/api/connect/onboarding", { method: "POST", body: JSON.stringify({ country }) });
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      Alert.alert("Couldn't open Stripe", e instanceof Error ? e.message : "Try again.");
    }
  }

  // Stripe fixes the country when the account is made, so it's only asked before that.
  const countryField = connect?.status === "not_connected" && (
    <View style={{ gap: 6 }}>
      <Text style={hint(t)}>Country where your business is based, as a two-letter code. It can&apos;t be changed later.</Text>
      <Input
        value={country}
        onChangeText={(c) => setCountry(c.toUpperCase())}
        maxLength={2}
        autoCapitalize="characters"
        autoCorrect={false}
        accessibilityLabel="Country code"
      />
    </View>
  );

  const linkFor = (e: EventType) => (me ? `${SITE_URL}/book/${me.username}/${e.slug}` : null);

  /** The web's three embed snippets, copied one at a time. */
  function embed(e: EventType) {
    if (!me) return;
    const path = `${encodeURIComponent(me.username)}/${encodeURIComponent(e.slug)}`;
    const snippets: [string, string][] = [
      ["Inline", `<iframe src="https://timeiq.app/book/${path}?embed=1" title="Book a meeting" width="100%" height="720" style="border:0;background:transparent"></iframe>`],
      ["Widget", `<script src="https://timeiq.app/embed.js" data-timeiq="${path}"></script>`],
      ["Popup button", `<script src="https://timeiq.app/embed.js" data-timeiq="${path}" data-mode="popup" data-label="Book a meeting"></script>`],
    ];
    Alert.alert("Copy embed code", "Paste it into your website's HTML.", [
      ...snippets.map(([text, code]) => ({ text, onPress: () => Clipboard.setStringAsync(code).then(() => Alert.alert(`${text} code copied`)) })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  }

  async function setActive(e: EventType, is_active: boolean) {
    setTypes((ts) => ts && ts.map((x) => (x.id === e.id ? { ...x, is_active } : x)));
    try {
      await api(`/api/event-types/${e.id}`, { method: "PATCH", body: JSON.stringify({ is_active }) });
    } catch (err) {
      setTypes((ts) => ts && ts.map((x) => (x.id === e.id ? { ...x, is_active: !is_active } : x)));
      Alert.alert("Not changed", err instanceof Error ? err.message : "Try again.");
    }
  }

  async function save() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return Alert.alert("Add a name", "For example: Intro call.");
    const priced = draft.price.trim();
    const cents = priced ? Math.round(Number(dotDecimal(priced)) * 100) : null;
    if (cents !== null && (!Number.isFinite(cents) || cents < 50)) return Alert.alert("Check the price", "Use at least 0.50, or leave it empty for a free meeting.");
    const was = types?.find((x) => String(x.id) === draft.id);
    const priceChanged = !was || (was.price_cents ?? null) !== cents || (was.currency ?? "usd") !== draft.currency;
    if (cents !== null && priceChanged && payments !== "ready") return Alert.alert("Set up payments first", "Finish Stripe setup to charge for bookings, or leave the price empty.");
    setSaving(true);
    const { id: _id, price: _price, currency, ...fields } = draft;
    const body = JSON.stringify({
      ...fields,
      name,
      location: draft.location.trim() || null,
      description: draft.description.trim() || null,
      // The server checks Stripe whenever a price is sent, so an unchanged price stays out.
      ...(priceChanged ? { price_cents: cents, currency } : {}),
    });
    try {
      if (draft.id) {
        await api(`/api/event-types/${draft.id}`, { method: "PATCH", body });
      } else {
        await api("/api/event-types", { method: "POST", body });
      }
      setDraft(null);
      await load();
    } catch (e) {
      Alert.alert("Not saved", e instanceof Error ? e.message : "Try again.");
    } finally {
      setSaving(false);
    }
  }

  function remove(e: EventType) {
    Alert.alert(`Delete ${e.name}?`, "Its booking link stops working. Existing bookings stay.", [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api(`/api/event-types/${e.id}`, { method: "DELETE" });
            setDraft(null);
            await load();
          } catch (err) {
            Alert.alert("Not deleted", err instanceof Error ? err.message : "Try again.");
          }
        },
      },
    ]);
  }

  if (draft) {
    const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
    const ask = (field: "phone" | "company" | "url", title: string) => {
      const collect = `collect_${field}` as const;
      const require = `require_${field}` as const;
      return (
        <View key={field}>
          <ToggleRow title={title} value={draft[collect]} onChange={(v) => set({ [collect]: v, ...(!v && { [require]: false }) } as Partial<Draft>)} />
          {draft[collect] && <ToggleRow title="Required" value={draft[require]} onChange={(v) => set({ [require]: v } as Partial<Draft>)} />}
        </View>
      );
    };
    return (
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Label>Name</Label>
        <Input accessibilityLabel="Name" value={draft.name} onChangeText={(name) => set({ name })} placeholder="Intro call" />
        <Label>Length</Label>
        <Chips options={[...new Set([...LENGTHS, draft.duration])].sort((a, b) => a - b).map((m) => ({ value: m, label: `${m} min` }))} value={draft.duration} onChange={(duration) => set({ duration })} />
        <Label>Meeting link or place</Label>
        <Input accessibilityLabel="Meeting link or place" value={draft.location} onChangeText={(location) => set({ location })} placeholder="Zoom, Google Meet, phone or an address" autoCapitalize="none" autoCorrect={false} />
        <Text style={hint(t)}>Goes on every invite for this event type.</Text>
        <Label>Description</Label>
        <Input accessibilityLabel="Description" value={draft.description} onChangeText={(description) => set({ description })} placeholder="What this meeting is for" multiline />
        <Label>Color</Label>
        <View style={styles.colors}>
          {COLORS.map((c) => (
            <Pressable key={c} accessibilityLabel={`Color ${c}`} accessibilityState={{ selected: draft.color === c }} onPress={() => set({ color: c })} style={[styles.swatch, { backgroundColor: c, borderColor: draft.color === c ? t.text : "transparent" }]} />
          ))}
        </View>

        <Label>Booking rules</Label>
        <Text style={sub(t)}>Minimum notice</Text>
        <Chips options={[0, 60, 240, 720, 1440, 2880].map((m) => ({ value: m, label: m ? `${m / 60} h` : "None" }))} value={draft.min_notice_minutes} onChange={(min_notice_minutes) => set({ min_notice_minutes })} />
        <Text style={sub(t)}>How far ahead</Text>
        <Chips options={[0, 7, 14, 30, 60, 90].map((d) => ({ value: d, label: d ? `${d} days` : "Any" }))} value={draft.max_days_ahead ?? 0} onChange={(d) => set({ max_days_ahead: d || null })} />
        <Text style={sub(t)}>Buffer between meetings</Text>
        <Chips options={[0, 5, 10, 15, 30, 60].map((m) => ({ value: m, label: m ? `${m} min` : "None" }))} value={draft.buffer_time} onChange={(buffer_time) => set({ buffer_time })} />
        <Text style={sub(t)}>Most bookings a day</Text>
        <Chips options={[0, 1, 2, 3, 4, 6, 8].map((n) => ({ value: n, label: n ? String(n) : "No limit" }))} value={draft.max_bookings_per_day ?? 0} onChange={(n) => set({ max_bookings_per_day: n || null })} />

        <Label>Reminders</Label>
        <Card style={{ paddingVertical: 4 }}>
          {REMINDERS.map((r) => (
            <ToggleRow
              key={r.value}
              title={r.label}
              value={draft.reminder_minutes.includes(r.value)}
              onChange={(on) => set({ reminder_minutes: on ? [...draft.reminder_minutes, r.value] : draft.reminder_minutes.filter((m) => m !== r.value) })}
            />
          ))}
          <ToggleRow title="Send reminders to me too" value={draft.remind_host} onChange={(remind_host) => set({ remind_host })} />
        </Card>

        <Label>Ask guests for</Label>
        <Card style={{ paddingVertical: 4 }}>
          {ask("phone", "Phone number")}
          {ask("company", "Company name")}
          {ask("url", "Website or LinkedIn")}
        </Card>

        <Label>Price</Label>
        {payments === "off" ? (
          <Text style={hint(t)}>Paid bookings aren&apos;t available right now.</Text>
        ) : (
          <>
            <View style={styles.priceRow}>
              <Input accessibilityLabel="Price" style={{ flex: 1 }} value={draft.price} onChangeText={(price) => set({ price })} placeholder="Free" keyboardType="decimal-pad" editable={payments === "ready"} />
            </View>
            {payments === "ready" && (
              <Chips options={CURRENCIES.map((c) => ({ value: c, label: c.toUpperCase() }))} value={draft.currency} onChange={(currency) => set({ currency })} />
            )}
            {payments === "needs_setup" ? (
              <>
                {countryField}
                <Pressable onPress={setUpPayments}>
                  <Text style={{ color: t.primary, fontWeight: "600" }}>Set up Stripe to charge for bookings</Text>
                </Pressable>
              </>
            ) : (
              <Text style={hint(t)}>Leave empty for free bookings. TimeIQ takes no platform fee.</Text>
            )}
          </>
        )}

        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}><Button title="Cancel" kind="secondary" onPress={() => setDraft(null)} /></View>
          <View style={{ flex: 1 }}><Button title="Save" busy={saving} onPress={save} /></View>
        </View>
        {draft.id && (
          <Button title="Embed on a website" kind="secondary" onPress={() => { const e = types?.find((x) => String(x.id) === draft.id); if (e) embed(e); }} />
        )}
        {draft.id && (
          <Button title="Duplicate" kind="secondary" onPress={() => setDraft({ ...draft, id: null, name: `${draft.name} (copy)` })} />
        )}
        {draft.id && (
          <Button title="Delete event type" kind="danger" onPress={() => { const e = types?.find((x) => String(x.id) === draft.id); if (e) remove(e); }} />
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.page, wide && styles.pageWide]}>
      {error && <Notice tone="error">{error}</Notice>}
      {!types && !error && <ActivityIndicator style={{ marginTop: 24 }} />}
      {types?.length === 0 && <Notice>No event types yet. Add one, like a 30-minute intro call, and share its link.</Notice>}

      <View style={wide ? styles.grid : styles.stack}>
      {types?.map((e, i) => {
        const link = linkFor(e);
        return (
          <View key={e.id} style={wide ? [styles.cell, cell(i)] : undefined}>
          <Card style={{ gap: 10, opacity: e.is_active ? 1 : 0.6, ...(wide && { flex: 1 }) }}>
            <View style={styles.head}>
              <View style={[styles.dot, { backgroundColor: e.color ?? colorFor(String(e.id)) }]} />
              <Pressable style={{ flex: 1 }} onPress={() => setDraft(draftOf(e))}>
                <Text style={{ color: t.text, fontSize: 17, fontWeight: "600" }}>{e.name}</Text>
                <Text style={{ color: t.muted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
                  {e.duration} min{e.location ? ` · ${e.location.replace(/^https?:\/\//, "")}` : ""}
                  {e.price_cents ? ` · paid` : ""}
                </Text>
              </Pressable>
              <Switch style={{ alignSelf: "center" }} value={e.is_active} onValueChange={(v) => setActive(e, v)} trackColor={{ true: t.switchOn }} accessibilityLabel={`${e.name} bookable`} />
            </View>
            {wide && (
              <View style={styles.more}>
                {!!e.description && <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }} numberOfLines={3}>{e.description}</Text>}
                {link && <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>{link.replace(/^https?:\/\//, "")}</Text>}
              </View>
            )}
            {link && e.is_active && (
              <View style={styles.actions}>
                <Pressable style={styles.action} onPress={() => Share.share({ message: link, url: link })}>
                  <Ionicons name="share-outline" size={17} color={t.primary} />
                  <Text style={{ color: t.primary, fontWeight: "600" }}>Share</Text>
                </Pressable>
                <Pressable
                  style={styles.action}
                  onPress={async () => {
                    await Clipboard.setStringAsync(link);
                    setCopied(String(e.id));
                    setTimeout(() => setCopied(null), 1500);
                  }}
                >
                  <Ionicons name={copied === String(e.id) ? "checkmark" : "copy-outline"} size={17} color={t.primary} />
                  <Text style={{ color: t.primary, fontWeight: "600" }}>{copied === String(e.id) ? "Copied" : "Copy link"}</Text>
                </Pressable>
                <Pressable style={styles.action} onPress={() => setDraft(draftOf(e))}>
                  <Ionicons name="create-outline" size={17} color={t.primary} />
                  <Text style={{ color: t.primary, fontWeight: "600" }}>Edit</Text>
                </Pressable>
              </View>
            )}
          </Card>
          </View>
        );
      })}
      </View>

      {types && (
        <View style={wide && { alignSelf: "flex-start", minWidth: 260 }}>
        <Button title="New event type" icon={<Ionicons name="add" size={20} color={t.primaryText} />} onPress={() => setDraft(draftOf())} />
        </View>
      )}

      <View style={wide ? [styles.row, fold?.x ? { gap: HINGE } : null] : styles.stack}>
      {connect && (
        <Card style={{ gap: 10, marginTop: 8, ...(wide && { flex: 1 }), ...(fold?.x && { flex: 0, width: fold.x - 24 - HINGE / 2 }) }}>
          <Label>Payments</Label>
          <Text style={{ color: t.text, fontSize: 15, lineHeight: 21 }}>
            {connect.status === "ready"
              ? `Stripe is connected. ${connect.payouts_enabled ? "Payouts are on." : "Payouts are paused until Stripe has what it needs."}`
              : connect.status === "needs_info"
              ? "Stripe needs a few more details before you can charge for bookings."
              : "Charge for a booking by connecting Stripe. TimeIQ takes no platform fee."}
          </Text>
          {connect.status === "ready" ? (
            <Button title="Open Stripe dashboard" kind="secondary" onPress={openStripe} />
          ) : (
            <>
              {countryField}
              <Button title={connect.status === "needs_info" ? "Finish Stripe setup" : "Set up payments"} kind="secondary" onPress={setUpPayments} />
            </>
          )}
        </Card>
      )}

      {types && me && (wide ? <View style={{ flex: 1, marginTop: 8, ...(fold?.x && !connect && { flex: 0, width: fold.x - 24 - HINGE / 2 }) }}><BookingBrandingCard me={me} /></View> : <BookingBrandingCard me={me} />)}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, paddingBottom: 48, ...readable },
  pageWide: { maxWidth: 1160, padding: 24 },
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -6 },
  cell: { padding: 6 },
  stack: { gap: 12 },
  more: { flex: 1, gap: 6, paddingLeft: 22 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, paddingLeft: 22 },
  action: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 32 },
  colors: { flexDirection: "row", gap: 12 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  priceRow: { flexDirection: "row", gap: 10 },
});

const hint = (t: Theme) => ({ color: t.muted, fontSize: 13, lineHeight: 18 });
const sub = (t: Theme) => ({ color: t.text, fontSize: 15, fontWeight: "600" as const, marginTop: 4 });
