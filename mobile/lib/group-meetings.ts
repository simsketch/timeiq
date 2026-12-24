/** Group meetings: find a time with several people (mirrors the website's types). */
import { fmt, timeOf, trimHour } from "./time";

export interface MeetingParticipant {
  id: string;
  email: string;
  name: string | null;
  responded: boolean;
  uses_calendar: boolean;
  link: string;
  /** Answer to the calendar invite of a booked meeting; null means none yet. */
  invite_answer?: "accepted" | "declined" | "tentative" | null;
}

export interface MeetingSlot {
  start: string;
  yes: number;
  no: number;
  pending: number;
  answers: Record<string, boolean | null>;
}

export interface MeetingSummary {
  id: string;
  title: string;
  status: "open" | "booked" | "cancelled";
  duration_minutes: number;
  window_start: string;
  window_end: string;
  starts_at: string | null;
  participant_count: number;
  responded_count: number;
  created_at: string;
  source: "app" | "email" | "accepted";
}

export interface MeetingDetail extends MeetingSummary {
  note: string | null;
  location: string | null;
  timezone: string;
  participants: MeetingParticipant[];
  slots: MeetingSlot[];
}

/** A participant's answer to the calendar invite. "none" only while it still matters, and only when TimeIQ sent the invite. */
export function inviteAnswer(m: MeetingSummary, p: MeetingParticipant) {
  const open = m.status === "booked" && m.source !== "accepted" && !!m.starts_at && new Date(m.starts_at).getTime() + m.duration_minutes * 60_000 > Date.now();
  return p.invite_answer ?? (open ? ("none" as const) : null);
}

export const personLabel = (p: { name: string | null; email: string }) => p.name || p.email;

/** "Tue, Nov 4, 9–9:30 AM EST" in `zone`. */
export function whenLabel(iso: string, minutes: number, zone: string): string {
  const start = new Date(iso);
  const end = new Date(start.getTime() + minutes * 60_000);
  const time = (d: Date) => trimHour(timeOf(d, zone));
  const day = fmt(start, zone, { weekday: "short", month: "short", day: "numeric" });
  // The zone's name stays en-US: other regions say "GMT-5" for "EST".
  const abbr = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(start).find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${day}, ${time(start)}–${time(end)} ${abbr}`;
}

/** Split typed or pasted text into email addresses. */
export function splitEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)))];
}
