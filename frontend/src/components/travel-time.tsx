"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useLocale, useTranslations } from "next-intl";
import { useToast } from "@/components/ui/use-toast";
import { apiFetch } from "@/lib/api";

export interface Travel {
  /** The synced event's id. */
  id: string;
  minutes: number;
  /** Reload the events: repeats of this one change too. */
  onSaved: () => void;
}

/** Picks how long before and after a synced event is blocked for getting there and back. */
export function TravelTime({ id, minutes, onSaved }: Travel) {
  const t = useTranslations("calendars.grid");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { getToken } = useAuth();
  const { toast } = useToast();
  const [value, setValue] = useState(minutes);
  const label = new Intl.NumberFormat(locale, { style: "unit", unit: "minute", unitDisplay: "long" });

  async function save(next: number) {
    const previous = value;
    setValue(next);
    try {
      const token = await getToken();
      await apiFetch(`/api/calendars/cached-events/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ travel_minutes: next }),
      });
      onSaved();
    } catch (error) {
      setValue(previous);
      toast({ title: tc("error"), description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    }
  }

  return (
    <label className="block text-sm font-medium">
      {t("travelTime")}
      <select
        value={value}
        onChange={(e) => save(Number(e.target.value))}
        className="mt-1 block rounded-[var(--bw-r-chip)] bg-[var(--bw-ground)] px-3 py-2 text-sm font-normal shadow-[inset_0_0_0_1.5px_var(--bw-line)]"
      >
        {[0, 15, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{label.format(m)}</option>)}
      </select>
      <span className="mt-1 block text-xs font-normal text-muted-foreground">{t("travelHint")}</span>
    </label>
  );
}
