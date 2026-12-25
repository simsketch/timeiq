import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { DateField } from "@/components/date-time-field";
import { Button, Chips, Input, Label, ToggleRow, readable } from "@/components/ui";
import { useApi } from "@/lib/api";
import { type MeetingDetail, splitEmails } from "@/lib/group-meetings";
import { useTheme } from "@/lib/theme";
import { isoDate, zoneDayStart } from "@/lib/time";
import { useMe } from "@/lib/use-me";

const LENGTHS = [15, 30, 45, 60, 90, 120];

export default function NewMeeting() {
  const t = useTheme();
  const api = useApi();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [people, setPeople] = useState("");
  const [duration, setDuration] = useState(30);
  // Days are the account zone's, as the server reads them; the phone's "today" can be a day off.
  const zone = useMe()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = isoDate(new Date(), zone);
  const [picked, setPicked] = useState<{ start?: string; end?: string }>({});
  const start = picked.start && picked.start > today ? picked.start : today;
  const lastDay = picked.end ?? isoDate(zoneDayStart(new Date(), zone, 6), zone);
  const end = lastDay < start ? start : lastDay;
  const setStart = (v: string) => setPicked((p) => ({ ...p, start: v }));
  const setEnd = (v: string) => setPicked((p) => ({ ...p, end: v }));
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [sendInvites, setSendInvites] = useState(true);
  const [saving, setSaving] = useState(false);
  const emails = splitEmails(people);

  async function create() {
    if (!title.trim()) return Alert.alert("Name the meeting", "For example: Project kickoff.");
    // Pasted names are skipped, but a mistyped address must not leave someone out unnoticed.
    const bad = people.split(/[\s,;]+/).find((s) => s.includes("@") && !splitEmails(s).length);
    if (bad) return Alert.alert("Check the addresses", `${bad} isn't an email address.`);
    if (!emails.length) return Alert.alert("Add someone", "Type or paste at least one email address.");
    if (end < start) return Alert.alert("Check the dates", "The last day comes before the first.");
    setSaving(true);
    try {
      const m = await api<MeetingDetail>("/api/group-meetings", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          duration_minutes: duration,
          window_start: start,
          window_end: end,
          participants: emails.map((email) => ({ email })),
          note: note.trim() || null,
          location: location.trim() || null,
          send_invites: sendInvites,
        }),
      });
      router.replace({ pathname: "/meeting/[id]", params: { id: m.id } });
    } catch (e) {
      Alert.alert("Not created", e instanceof Error ? e.message : "Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View>
        <Label>What&apos;s it for?</Label>
        <Input accessibilityLabel="What's it for?" value={title} onChangeText={setTitle} placeholder="Project kickoff" />
      </View>
      <View>
        <Label>Who&apos;s invited?</Label>
        <Input accessibilityLabel="Who's invited?" value={people} onChangeText={setPeople} placeholder="ana@example.com, sam@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" multiline />
        <Text style={[styles.hint, { color: t.muted }]}>
          {emails.length ? `${emails.length} ${emails.length === 1 ? "person" : "people"}, plus you. ` : ""}Your own calendar is included automatically.
        </Text>
      </View>
      <View>
        <Label>Length</Label>
        <Chips options={LENGTHS.map((m) => ({ value: m, label: m < 60 ? `${m} min` : `${m / 60} hr` }))} value={duration} onChange={setDuration} />
      </View>
      <View style={styles.dates}>
        <View style={{ flex: 1 }}>
          <Label>From</Label>
          <DateField value={start} onChange={setStart} minimum={today} />
        </View>
        <View style={{ flex: 1 }}>
          <Label>To</Label>
          <DateField value={end} onChange={setEnd} minimum={start} />
        </View>
      </View>
      <View>
        <Label>Where (optional)</Label>
        <Input accessibilityLabel="Where, optional" value={location} onChangeText={setLocation} placeholder="Zoom link, address or phone" autoCapitalize="none" />
      </View>
      <View>
        <Label>Note to everyone (optional)</Label>
        <Input accessibilityLabel="Note to everyone, optional" value={note} onChangeText={setNote} multiline />
      </View>
      <ToggleRow title="Email everyone their link now" detail="Turn off to copy and send the links yourself." value={sendInvites} onChange={setSendInvites} />
      <Button title={sendInvites ? "Send invites" : "Create"} busy={saving} onPress={create} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 18, paddingBottom: 48, ...readable },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 6 },
  dates: { flexDirection: "row", gap: 12 },
});
