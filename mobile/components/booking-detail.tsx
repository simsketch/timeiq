import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { DateTimeField } from "@/components/date-time-field";
import { Button, Card, Label, Notice, readable } from "@/components/ui";
import { ApiError, type Booking, type EventType, useApi } from "@/lib/api";
import { colorFor, useTheme } from "@/lib/theme";
import { fmt, timeOf } from "@/lib/time";
import { useMe } from "@/lib/use-me";

/**
 * One booking: who, when, and reschedule / cancel. Its own screen on phones; on wide windows the
 * Bookings tab shows it beside the list, passing onDone to refresh the list instead of going back.
 */
export function BookingDetail({ id, onDone }: { id: string; onDone?: () => void }) {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const me = useMe();
  const zone = me?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [booking, setBooking] = useState<Booking | null>(null);
  const [type, setType] = useState<EventType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const all = await api<Booking[]>("/api/bookings");
      // Follow a reschedule chain to the current booking.
      let b = all.find((x) => x.id === id) ?? null;
      for (let next = b && all.find((x) => x.rescheduled_from_id === b!.id); next; next = all.find((x) => x.rescheduled_from_id === b!.id)) b = next;
      setBooking(b);
      if (!b) return setError("This booking wasn't found.");
      const types = await api<EventType[]>("/api/event-types");
      setType(types.find((x) => String(x.id) === String(b!.event_type_id)) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load this booking.");
    }
  }, [api, id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set after the request
    load();
  }, [load]);

  if (!booking) {
    return <View style={styles.center}>{error ? <Notice tone="warn">{error}</Notice> : <ActivityIndicator />}</View>;
  }

  const start = new Date(booking.starts_at);
  const end = new Date(booking.ends_at);
  const live = ["confirmed", "pending_payment"].includes(booking.status);
  const upcoming = live && start > new Date();

  function cancel() {
    Alert.alert("Cancel this booking?", `${booking!.visitor_name} gets a cancellation email.${booking!.series_id ? " Only this week is cancelled; the other weeks stay." : ""}${booking!.price_cents != null ? " Paid bookings are refunded in full." : ""}`, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel booking",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            const done = await api<Booking>(`/api/bookings/${booking!.id}`, { method: "PATCH" });
            const refund = refundLabel(done.refund_status);
            if (refund?.problem) Alert.alert("Booking cancelled", refund.text);
            if (onDone) onDone();
            else router.back();
          } catch (e) {
            Alert.alert("Not cancelled", e instanceof Error ? e.message : "Try again.");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  async function move(to: Date, allowConflict = false) {
    setBusy(true);
    try {
      const moved = await api<Booking>(`/api/bookings/${booking!.id}/reschedule`, {
        method: "POST",
        body: JSON.stringify({ starts_at: to.toISOString(), allow_conflict: allowConflict }),
      });
      setMoving(null);
      setBooking(moved);
      onDone?.();
      Alert.alert("Moved", `${moved.visitor_name} got the updated invite.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : "The booking didn't move.";
      if (e instanceof ApiError && e.status === 409 && !allowConflict) {
        Alert.alert("This time overlaps", message.replace(/^This time overlaps: /, ""), [
          { text: "Pick another time", style: "cancel" },
          { text: "Move anyway", onPress: () => move(to, true) },
        ]);
      } else {
        Alert.alert("Not moved", message);
      }
    } finally {
      setBusy(false);
    }
  }

  const answer = (email: string) => {
    const a = booking.guest_responses?.[email.toLowerCase()];
    const at = booking.proposed_times?.[email.toLowerCase()];
    const suggested = at ? `, suggested ${fmt(new Date(at), zone, { weekday: "short", month: "short", day: "numeric" })} at ${timeOf(new Date(at), zone)}` : "";
    if (a) return ` · ${{ accepted: "Accepted", declined: "Declined", tentative: "Maybe" }[a]}${suggested}`;
    return booking.status === "confirmed" && end > new Date() ? " · No reply yet" : "";
  };
  const refund = refundLabel(booking.refund_status);
  const guestZone = booking.timezone && booking.timezone !== zone ? booking.timezone : null;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {!onDone && <Stack.Screen options={{ title: booking.visitor_name }} />}
      <Card>
        <View style={styles.titleRow}>
          <View style={[styles.swatch, { backgroundColor: colorFor(String(booking.event_type_id)) }]} />
          <Text style={[styles.type, { color: t.muted }]}>{type?.name ?? "Booking"}{booking.series_id ? " · Weekly" : ""}</Text>
          {booking.status !== "confirmed" && <Text style={[styles.status, { color: t.muted, borderColor: t.border }]}>{statusLabel(booking.status)}</Text>}
        </View>
        <Text style={[styles.name, { color: t.text }]}>{booking.title ? `${booking.title} · ` : ""}{booking.visitor_name}</Text>
        <Text style={[styles.when, { color: t.text }]}>{fmt(start, zone, { weekday: "long", month: "long", day: "numeric" })}</Text>
        <Text style={[styles.time, { color: t.muted }]}>
          {timeOf(start, zone)} – {timeOf(end, zone)}
          {guestZone ? `  ·  ${timeOf(start, guestZone)} for them (${guestZone.replace(/_/g, " ")})` : ""}
        </Text>
        {type?.location && (
          <Text style={[styles.link, { color: t.primary }]} onPress={() => /^https?:/.test(type.location!) && Linking.openURL(type.location!)}>
            {type.location}
          </Text>
        )}
      </Card>

      <Card style={{ gap: 12 }}>
        <Detail label="Email" value={booking.visitor_email + answer(booking.visitor_email)} onPress={() => Linking.openURL(`mailto:${booking.visitor_email}`)} />
        {!!booking.guest_emails?.length && <Detail label="Other guests" value={booking.guest_emails.map((e) => e + answer(e)).join("\n")} />}
        {booking.visitor_phone && <Detail label="Phone" value={booking.visitor_phone} onPress={() => Linking.openURL(`tel:${booking.visitor_phone}`)} />}
        {booking.visitor_company && <Detail label="Company" value={booking.visitor_company} />}
        {booking.visitor_url && <Detail label="Website" value={booking.visitor_url} onPress={/^https?:/i.test(booking.visitor_url) ? () => Linking.openURL(booking.visitor_url!) : undefined} />}
        {booking.visitor_notes && <Detail label="Note" value={booking.visitor_notes} />}
        {booking.price_cents != null && <Detail label={booking.status === "pending_payment" ? "Price" : "Paid"} value={`${booking.currency.toUpperCase()} ${(booking.price_cents / 100).toFixed(2)}`} />}
        {refund && <Detail label="Refund" value={refund.text} />}
      </Card>

      {upcoming && booking.status === "confirmed" && (
        moving ? (
          <Card style={{ gap: 12 }}>
            <Label>Move to</Label>
            <DateTimeField value={moving} onChange={setMoving} zone={zone} />
            <Button title="Move and send the new invite" onPress={() => move(moving)} busy={busy} />
            <Button title="Never mind" kind="secondary" onPress={() => setMoving(null)} />
          </Card>
        ) : (
          <Button title="Reschedule" kind="secondary" icon={<Ionicons name="time-outline" size={18} color={t.text} />} onPress={() => setMoving(start)} />
        )
      )}
      <Button title="Email guest" kind="secondary" icon={<Ionicons name="mail-outline" size={18} color={t.text} />} onPress={() => Linking.openURL(`mailto:${booking.visitor_email}`)} />
      {upcoming && <Button title="Cancel booking" kind="danger" onPress={cancel} busy={busy && !moving} />}
    </ScrollView>
  );
}

function Detail({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <View>
      <Text style={{ color: t.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: onPress ? t.primary : t.text, fontSize: 16, marginTop: 2 }} onPress={onPress} selectable>
        {value}
      </Text>
    </View>
  );
}

function refundLabel(status?: string | null): { text: string; problem?: boolean } | undefined {
  switch (status) {
    case "succeeded": return { text: "Refunded" };
    case "pending":
    case "requires_action": return { text: "On its way" };
    case "failed":
    case "canceled": return { text: "The refund did not go through. Refund this payment in your Stripe Dashboard.", problem: true };
    case "disputed": return { text: "This payment is disputed with the card issuer, who decides on the refund.", problem: true };
  }
}

function statusLabel(s: string) {
  return s === "pending_payment" ? "Waiting for payment" : s === "cancelled" ? "Cancelled" : s === "rescheduled" ? "Moved" : s;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  page: { padding: 16, gap: 12, paddingBottom: 48, ...readable },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  type: { fontSize: 14, fontWeight: "600", flex: 1 },
  status: { fontSize: 12, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  name: { fontSize: 26, fontWeight: "800", marginTop: 8 },
  when: { fontSize: 17, fontWeight: "600", marginTop: 6 },
  time: { fontSize: 15, marginTop: 2 },
  link: { fontSize: 15, marginTop: 10 },
});
