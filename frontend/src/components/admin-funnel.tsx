"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type Counts = {
  signed_up: number; calendar: number; booking: number; paid: number;
  booking_after_calendar: number; paid_after_booking: number;
  stalled_calendar: number; stalled_booking: number; stalled_paid: number;
  complimentary: number; canceled: number;
};
type Source = { source: string | null; campaign: string | null; ad: string | null };
type Stalled = Source & {
  name: string | null; email: string; username: string; created_at: string; subscription_status: string;
  stalled_before: "calendar" | "booking" | "paid"; bookings: number;
};
type Funnel = {
  generated_at: string; sources_since: string; free_meetings: number;
  totals: Counts; weeks: (Counts & { week: string })[]; sources: (Counts & Source)[]; stalled: Stalled[];
};

const card = "rounded-[var(--bw-r-block)] bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)] p-5";
const stalledLabels = { calendar: "Connecting a calendar", booking: "First booking", paid: "Paying" };
const percent = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : "—";
const sourceName = (row: Source) => [row.source, row.campaign, row.ad].filter(Boolean).join(" / ") || "No ad tag";

function steps(row: Counts) {
  return [
    { label: "Signed up", count: row.signed_up },
    { label: "Calendar connected", count: row.calendar, rate: percent(row.calendar, row.signed_up), from: "sign-ups", stalled: row.stalled_calendar },
    { label: "First booking", count: row.booking, rate: percent(row.booking_after_calendar, row.calendar), from: "people with a calendar", stalled: row.stalled_booking },
    { label: "Paid", count: row.paid, rate: percent(row.paid_after_booking, row.booking), from: "people with a booking", stalled: row.stalled_paid },
  ];
}

function Breakdown({ first, rows }: { first: string; rows: { label: string; counts: Counts }[] }) {
  return (
    <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr className="border-b text-muted-foreground">{[first, "Signed up", "Calendar connected", "First booking", "Paid", "Most stall before"].map((label) => <th key={label} scope="col" className="whitespace-nowrap p-3 font-medium">{label}</th>)}</tr></thead>
      <tbody>{rows.map(({ label, counts }, index) => {
        const worst = (["calendar", "booking", "paid"] as const).map((step) => ({ step, count: counts[`stalled_${step}`] })).reduce((a, b) => b.count > a.count ? b : a);
        return <tr key={index} className="border-b last:border-0">
          <td className="p-3">{label}</td>
          {steps(counts).map((step) => <td key={step.label} className={step.count ? "whitespace-nowrap p-3 tabular-nums" : "whitespace-nowrap p-3 tabular-nums text-muted-foreground"}>{step.count}{step.rate && <span className="text-muted-foreground"> · {step.rate}</span>}</td>)}
          <td className="whitespace-nowrap p-3">{worst.count ? `${stalledLabels[worst.step]} (${worst.count})` : "—"}</td>
        </tr>;
      })}</tbody>
    </table></div>
  );
}

export function AdminFunnel() {
  const { getToken } = useAuth();
  const [data, setData] = useState<Funnel | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setData(null); setError("");
      try {
        const token = await getToken();
        const result = await apiFetch<Funnel>("/api/admin/funnel", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        if (!cancelled) setData(result);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load the funnel.");
      }
    })();
    return () => { cancelled = true; };
  }, [refresh, getToken]);
  const stalledTotal = data ? data.totals.stalled_calendar + data.totals.stalled_booking + data.totals.stalled_paid : 0;
  return <>
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">From sign-up to paid · all time</h2>
          <p className="mt-1 text-sm text-muted-foreground">Your own account is left out. Test accounts aren&apos;t marked, so they are counted.</p>
        </div>
        <Button variant="outline" disabled={!data && !error} onClick={() => setRefresh((n) => n + 1)}>Refresh funnel</Button>
      </div>
      {!data && !error && <p role="status" className="mt-4 text-sm">Loading funnel…</p>}
      {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4">{error}</p>}
      {data && <>
        <ol className="mt-5 space-y-4">
          {steps(data.totals).map((step) => <li key={step.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
              <span className="font-medium">{step.label}</span>
              <span className="text-muted-foreground"><span className="text-xl font-semibold tabular-nums text-foreground">{step.count.toLocaleString()}</span>{step.rate && ` · ${step.rate} of ${step.from}`}</span>
            </div>
            <div className="mt-1 h-3 rounded-r bg-muted-foreground/20" aria-hidden="true"><div className="h-full rounded-r bg-[var(--bw-ink)]" style={{ width: `${data.totals.signed_up ? step.count / data.totals.signed_up * 100 : 0}%` }} /></div>
            {step.stalled !== undefined && <p className="mt-1 text-xs text-muted-foreground">{step.stalled.toLocaleString()} stalled before this step</p>}
          </li>)}
        </ol>
        <h3 className="mt-6 text-sm font-semibold">What these numbers can&apos;t show</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Website visits and ad clicks aren&apos;t stored in TimeIQ, so this starts at sign-up. Ad clicks are under Ad performance. Deleted accounts are gone from every count.</li>
          <li>Calendar connected means one is there today. Removing a calendar erases its record, so someone who connected one and later removed it appears as never connected.</li>
          <li>First booking counts any meeting booked through TimeIQ, including ones since cancelled and ones the host added. Group meetings aren&apos;t counted.</li>
          <li>Paid means an active subscription today. Payment dates aren&apos;t stored. {data.totals.canceled} cancelled {data.totals.canceled === 1 ? "plan counts" : "plans count"} as unpaid. {data.totals.complimentary} complimentary {data.totals.complimentary === 1 ? "account is" : "accounts are"} never counted as paid or as stalled before paying.</li>
          <li>The first {data.free_meetings} meetings are free, so someone stalled before paying may not have been asked to pay yet.</li>
          <li>Some people skip a step, so each percentage only follows people who did the step before it.</li>
        </ul>
      </>}
    </section>
    {data && <>
      <section className={card}>
        <h2 className="text-lg font-semibold">Funnel by sign-up week</h2>
        <p className="mt-1 text-sm text-muted-foreground">Last {data.weeks.length} weeks, starting Mondays in UTC. Each row follows the people who joined that week up to today, so recent weeks have had less time to finish.</p>
        <Breakdown first="Week of" rows={data.weeks.map((week, i) => ({ label: i ? week.week : `${week.week} (so far)`, counts: week }))} />
      </section>
      <section className={card}>
        <h2 className="text-lg font-semibold">Funnel by sign-up source</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sign-ups since {data.sources_since}, when TimeIQ began recording sources. No ad tag covers direct visits, search, the iPhone app, untagged links and blocked tracking, which can&apos;t be told apart. Top 100 sources.</p>
        <Breakdown first="Source / campaign / ad" rows={data.sources.map((source) => ({ label: sourceName(source), counts: source }))} />
        {!data.sources.length && <p className="mt-4 text-sm text-muted-foreground">No sign-ups yet.</p>}
      </section>
      <section className={card}>
        <h2 className="text-lg font-semibold">Stalled users</h2>
        <p className="mt-1 text-sm text-muted-foreground">{stalledTotal > data.stalled.length ? `Newest ${data.stalled.length} of ${stalledTotal.toLocaleString()}` : `All ${stalledTotal.toLocaleString()}`}, newest first, with the first step each one hasn&apos;t done.</p>
        <div className="mt-4 max-h-[32rem] overflow-auto" tabIndex={0} role="region" aria-label="Stalled users"><table className="w-full text-left text-sm">
          <thead><tr className="border-b text-muted-foreground">{["User", "Email", "Joined", "Stalled before", "Source", "Bookings", "Subscription"].map((label) => <th key={label} scope="col" className="p-3 font-medium">{label}</th>)}</tr></thead>
          <tbody>{data.stalled.map((user) => <tr key={user.username} className="border-b last:border-0">
            <td className="p-3">{user.name || user.username}<span className="block text-xs text-muted-foreground">@{user.username}</span></td>
            <td className="p-3">{user.email}</td>
            <td className="whitespace-nowrap p-3">{new Date(user.created_at).toLocaleDateString()}</td>
            <td className="whitespace-nowrap p-3">{stalledLabels[user.stalled_before]}</td>
            <td className="p-3">{user.created_at < data.sources_since ? "Not recorded" : sourceName(user)}</td>
            <td className={user.bookings ? "p-3 tabular-nums" : "p-3 tabular-nums text-muted-foreground"}>{user.bookings}</td>
            <td className="p-3">{user.subscription_status}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </>}
  </>;
}
