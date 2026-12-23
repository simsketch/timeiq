import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { useTheme } from "@/lib/theme";
import { LOCALE, fmt, wallParts, zoneTime } from "@/lib/time";

/** A date-and-time picker shown in the account's zone. iOS shows it inline;
 * Android opens the system date dialog, then the time dialog. */
export function DateTimeField({ value, onChange, zone }: { value: Date; onChange: (d: Date) => void; zone: string }) {
  const t = useTheme();
  const [androidStep, setAndroidStep] = useState<"date" | "time" | null>(null);
  // The picker works in the phone's zone, so it is handed `zone`'s wall clock as if it were local.
  const wall = wallParts(value, zone);
  const shown = new Date(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  // The picked wall clock is looked up in `zone` on its own day, so a pick across a clock change isn't an hour off.
  const back = (d: Date) => {
    const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(wall.year, wall.month - 1, wall.day)) / 86_400_000);
    onChange(zoneTime(value, zone, days, d.getHours() * 60 + d.getMinutes()));
  };

  if (Platform.OS === "ios") {
    return (
      <View style={styles.ios}>
        <DateTimePicker value={shown} mode="datetime" minuteInterval={5} onChange={(_, d) => d && back(d)} accentColor={t.primary} />
      </View>
    );
  }
  return (
    <>
      <Pressable onPress={() => setAndroidStep("date")} style={[styles.android, { borderColor: t.border, backgroundColor: t.card }]}>
        <Text style={{ color: t.text, fontSize: 16 }}>
          {fmt(value, zone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
        </Text>
      </Pressable>
      {androidStep && (
        <DateTimePicker
          value={shown}
          mode={androidStep}
          minuteInterval={5}
          onChange={(e, d) => {
            if (e.type !== "set" || !d) return setAndroidStep(null);
            back(d);
            setAndroidStep(androidStep === "date" ? "time" : null);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ios: { alignItems: "flex-start" },
  android: { borderWidth: 1, borderRadius: 12, padding: 14 },
});

/** A calendar-date picker over "YYYY-MM-DD" strings (no time or zone involved). */
export function DateField({ value, onChange, minimum }: { value: string; onChange: (v: string) => void; minimum?: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [y, m, d] = value.split("-").map(Number);
  const asDate = new Date(y, m - 1, d, 12);
  const min = minimum ? new Date(`${minimum}T12:00:00`) : undefined;
  const pick = (picked: Date) =>
    onChange(`${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, "0")}-${String(picked.getDate()).padStart(2, "0")}`);

  if (Platform.OS === "ios") {
    return (
      <View style={styles.ios}>
        <DateTimePicker value={asDate} mode="date" minimumDate={min} onChange={(_, picked) => picked && pick(picked)} accentColor={t.primary} />
      </View>
    );
  }
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.android, { borderColor: t.border, backgroundColor: t.card }]}>
        <Text style={{ color: t.text, fontSize: 16 }}>{asDate.toLocaleDateString(LOCALE, { weekday: "short", month: "short", day: "numeric" })}</Text>
      </Pressable>
      {open && (
        <DateTimePicker
          value={asDate}
          mode="date"
          minimumDate={min}
          onChange={(e, picked) => {
            setOpen(false);
            if (e.type === "set" && picked) pick(picked);
          }}
        />
      )}
    </>
  );
}
