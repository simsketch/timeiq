"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { meetingCost } from "./math";
import { InputProblem, NumberField, Panel, Result, firstProblem, useNumbers } from "./ui";

/** What a recurring meeting costs in salary time. */
export function MeetingCostCalculator() {
  const t = useTranslations("tools.meetingCost");
  const u = useTranslations("tools.units");
  const tools = useTranslations("tools");
  const { money, num } = useNumbers();
  const [people, setPeople] = useState(6);
  const [salary, setSalary] = useState(85000);
  const [minutes, setMinutes] = useState(60);
  const [perWeek, setPerWeek] = useState(1);
  const [overhead, setOverhead] = useState(30);

  const problem = firstProblem([
    [people >= 1, t("errPeople")],
    [salary >= 0, tools("salary.errSalary")],
    [minutes > 0, tools("capacity.errLength")],
    [perWeek >= 0, t("errPerWeek")],
    [overhead >= 0, t("errOverhead")],
  ]);
  const show = (v: string) => (problem ? "—" : v);
  const { perMeeting, yearly, hoursYear, savedAt30 } = meetingCost(people, salary, minutes, perWeek, overhead);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  // The lead magnet: the same numbers, emailed with tips (backend/app/routers/leads.py).
  async function sendReport(e: FormEvent) {
    e.preventDefault();
    setState("sending");
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ""}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "meeting-cost", meeting: { people, salary, minutes, per_week: perWeek, overhead } }),
      });
      setState(res.ok ? "sent" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <Panel>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label={t("people")} min={1} value={people} onChange={setPeople} />
        <NumberField label={t("salary")} prefix="$" value={salary} onChange={setSalary} step={1000} />
        <NumberField label={t("length")} suffix={u("minutes")} value={minutes} onChange={setMinutes} step={5} />
        <NumberField label={t("perWeek")} value={perWeek} onChange={setPerWeek} step={0.5} hint={t("perWeekHint")} />
        <NumberField label={t("overhead")} suffix={u("percentOnSalary")} value={overhead} onChange={setOverhead} hint={t("overheadHint")} />
      </div>
      <InputProblem message={problem} />
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Result big label={t("perMeeting")} value={show(money(perMeeting))} />
        <Result big label={t("perYear")} value={show(money(yearly))} />
        <Result label={t("peopleHours")} value={show(num(hoursYear))} />
        <Result label={t("savings")} value={minutes > 30 ? show(u("perYearSuffix", { amount: money(savedAt30) })) : "—"} />
      </div>
      <form id="report" onSubmit={sendReport} className="mt-6 scroll-mt-28 rounded-2xl border bg-background p-5">
        <div className="font-semibold tracking-tight">{t("reportTitle")}</div>
        <p className="mt-1 text-sm text-muted-foreground">{t("reportBody")}</p>
        {state === "sent" ? (
          <p className="mt-4 text-sm font-medium text-[#b34409]" role="status">{t("reportSent")}</p>
        ) : (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="report-email">{t("reportEmail")}</label>
            <input
              id="report-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("reportEmail")}
              className="h-11 min-h-11 flex-1 rounded-full border bg-background px-4 text-sm outline-none focus:ring-2 focus:ring-[#f26a1b]/40"
            />
            <button
              type="submit"
              disabled={state === "sending" || !!problem}
              className="h-11 rounded-full bg-[#f26a1b] px-5 text-sm font-semibold text-[var(--bw-ink)] transition hover:bg-[#d95c12] disabled:opacity-60"
            >
              {t("reportButton")}
            </button>
          </div>
        )}
        {state === "error" && <p className="mt-2 text-sm text-red-600" role="alert">{t("reportError")}</p>}
        <p className="mt-3 text-xs text-muted-foreground">{t("reportFine")}</p>
      </form>
    </Panel>
  );
}
