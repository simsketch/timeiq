"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { COMMON_ZONES, isValidZone, zoneAbbr } from "@/lib/availability-share";
import { offsetHours, sharedHours, strip } from "./math";
import { NumberField, Panel } from "./ui";

/** An hour of the day (fractions are minutes) as the locale writes it: "9 AM", "9 Uhr", "21 h 30". */
function clock(h: number, locale: string): string {
  const x = ((h % 24) + 24) % 24;
  const hh = Math.floor(x);
  const mm = Math.round((x - hh) * 60);
  return new Date(Date.UTC(2000, 0, 1, hh, mm)).toLocaleTimeString(locale, {
    hour: "numeric", minute: mm ? "2-digit" : undefined, timeZone: "UTC",
  });
}

/** Working hours several time zones share, drawn on one 24-hour strip. */
export function TimezoneOverlapCalculator() {
  const t = useTranslations("tools.overlap");
  const locale = useLocale();
  const [zones, setZones] = useState<string[]>(["America/New_York", "America/Los_Angeles", "Europe/London"]);
  const [start, setStart] = useState(9);
  const [end, setEnd] = useState(17);
  const [custom, setCustom] = useState("");
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    // Read the clock after hydration so the server and browser agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
  }, []);

  const atMs = now ? now.getTime() : Date.UTC(2026, 10, 4, 12);
  const at = useMemo(() => new Date(atMs), [atMs]);
  const base = zones[0];
  const offsets = useMemo(() => zones.map((z) => offsetHours(z, at)), [zones, at]);

  const { windows, folded, shared, overlap } = sharedHours(offsets, start, end);

  function add(zone: string) {
    if (!zone || zones.includes(zone) || !isValidZone(zone)) return;
    setZones([...zones, zone]);
    setCustom("");
  }

  return (
    <Panel>
      <div className="flex flex-wrap gap-2">
        {zones.map((z, i) => (
          <span key={z} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-sm">
            <span className="font-medium">{zoneAbbr(z, at)}</span>
            <span className="text-muted-foreground">{z.replace(/_/g, " ")}</span>
            {zones.length > 2 && (
              <button type="button" aria-label={t("remove", { zone: z })} onClick={() => setZones(zones.filter((_, j) => j !== i))}>
                <X className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
              </button>
            )}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value="" onChange={(e) => add(e.target.value)} aria-label={t("add")}>
          <option value="">{t("addOption")}</option>
          {COMMON_ZONES.filter((z) => !zones.includes(z.zone)).map((z) => (
            <option key={z.zone} value={z.zone}>{z.label} ({zoneAbbr(z.zone, at)})</option>
          ))}
        </select>
        <input
          className="h-9 w-48 rounded-md border bg-background px-2 text-sm"
          placeholder={t("other")}
          aria-label={t("other")}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add(custom.trim())}
        />
      </div>
      <div className="mt-5 grid max-w-sm grid-cols-2 gap-4">
        <NumberField label={t("starts")} suffix=":00" value={start} onChange={(n) => setStart(Math.min(Math.max(n, 0), 23))} />
        <NumberField label={t("ends")} suffix=":00" value={end} onChange={(n) => setEnd(Math.min(Math.max(n, 1), 24))} />
      </div>

      <div className="mt-6 space-y-2">
        {zones.map((z, i) => (
          <div key={z} className="grid grid-cols-[64px_1fr] items-center gap-3">
            <span className="text-sm font-medium">{zoneAbbr(z, at)}</span>
            <div className="relative h-7 overflow-hidden rounded-md bg-muted">
              {strip(windows[i][0], windows[i][1]).map(([a, b]) => (
                <div key={a} className="absolute inset-y-0 bg-[hsl(var(--aurora-4)/0.35)]" style={{ left: `${(a / 24) * 100}%`, width: `${((b - a) / 24) * 100}%` }} />
              ))}
              {overlap > 0 &&
                folded.map(([a, b]) => (
                  <div key={"o" + a} className="absolute inset-y-0 bg-[hsl(var(--aurora-1)/0.9)]" style={{ left: `${(a / 24) * 100}%`, width: `${((b - a) / 24) * 100}%` }} />
                ))}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-[64px_1fr] gap-3 text-[11px] text-muted-foreground">
          <span />
          {/* After hydration: servers and browsers can write an hour differently (Korean "AM 6시" and "오전 6시"). */}
          <div className="flex justify-between">{[0, 6, 12, 18, 24].map((h) => <span key={h}>{now ? clock(h, locale) : "\u00a0"}</span>)}</div>
        </div>
        <p className="text-xs text-muted-foreground">{t("legend", { zone: zoneAbbr(base, at) })}</p>
      </div>

      <div className="mt-6 rounded-xl border bg-background/70 p-4">
        {overlap > 0 ? (
          <>
            <div className="text-xs font-mono uppercase tracking-wider text-muted-foreground">{t("shared")}</div>
            <div className="mt-1 text-2xl font-semibold">
              {t("hoursADay", { hours: Math.round(overlap * 10) / 10 })}
            </div>
            {shared.map(([lo, hi]) => (
              <ul key={lo} className="mt-3 space-y-1 text-sm">
                {zones.map((z, i) => {
                  const shift = offsets[i] - offsets[0];
                  // Which calendar day this is for each place, against the first zone's day.
                  const day = Math.floor((lo + shift) / 24) - Math.floor(lo / 24);
                  return (
                    <li key={z} className="tabular-nums">
                      <span className="font-medium">{zoneAbbr(z, at)}:</span> {clock(lo + shift, locale)}–{clock(hi + shift, locale)}
                      {day !== 0 && (
                        <span className="text-muted-foreground"> ({day > 0 ? t("nextDay") : t("previousDay")})</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ))}
          </>
        ) : (
          <div className="text-sm">
            <span className="font-semibold">{t("none")}</span> {t("noneHint")}
          </div>
        )}
      </div>
    </Panel>
  );
}
