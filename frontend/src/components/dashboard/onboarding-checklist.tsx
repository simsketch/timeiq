"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarDays, Check, Link2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "timeiq.onboarding.dismissed";

interface Step {
  key: "eventType" | "calendar" | "booking";
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  done: boolean;
}

/**
 * Three-step setup card for new accounts. Reads completion from the same
 * endpoints the pages use and hides itself once everything is done or the
 * user dismisses it.
 */
export function OnboardingChecklist() {
  const t = useTranslations("onboarding");
  const { getToken } = useAuth();
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let wasDismissed = false;
    try {
      wasDismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    (async () => {
      try {
        const token = await getToken();
        const headers = { Authorization: `Bearer ${token}` };
        const [eventTypes, calendars, bookings] = await Promise.all([
          apiFetch<unknown[]>("/api/event-types", { headers }),
          apiFetch<unknown[]>("/api/calendars", { headers }),
          apiFetch<unknown[]>("/api/bookings", { headers }),
        ]);
        // The card stays hidden until the steps load; the stored choice applies with them.
        setDismissed(wasDismissed);
        setSteps([
          {
            key: "calendar",
            href: "/calendars",
            icon: CalendarDays,
            done: calendars.length > 0,
          },
          {
            key: "eventType",
            href: "/event-types",
            icon: Link2,
            done: eventTypes.length > 0,
          },
          {
            key: "booking",
            href: "/bookings",
            icon: Users,
            done: bookings.length > 0,
          },
        ]);
      } catch {
        setSteps(null);
      }
    })();
  }, [getToken]);

  // Until a calendar is connected the card can't be dismissed: it's the step everything else needs.
  const calendarDone = steps?.find((s) => s.key === "calendar")?.done ?? false;
  if (!steps || (dismissed && calendarDone)) return null;
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const next = steps.find((s) => !s.done)!;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    setDismissed(true);
  }

  return (
    <div className="relative rounded-[var(--bw-r-tray)] bg-[var(--bw-base)] p-5 sm:p-7">
      {calendarDone && <button
        type="button"
        aria-label={t("dismiss")}
        onClick={dismiss}
        className="absolute top-4 right-4 h-8 w-8 inline-flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-foreground/5"
      >
        <X className="h-4 w-4" />
      </button>}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5 pr-8">
        <div className="min-w-0">
          <div className="text-xs font-mono uppercase tracking-[0.2em] text-muted-foreground mb-2">
            {t("progress", { done: doneCount, total: steps.length })}
          </div>
          <h2 className="font-[family-name:var(--bw-display)] text-2xl font-extrabold tracking-[-0.03em] text-balance">{t("heading")}</h2>
        </div>
        <Button asChild>
          <Link href={next.href}>
            {t(`${next.key}.title`)}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--bw-line)] overflow-hidden mb-6">
        <div
          className="h-full rounded-full bg-[var(--bw-ink)] transition-all"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className={cn(
                "flex gap-3 rounded-[var(--bw-r-block)] p-4 transition-colors h-full",
                s.done ? "bg-[var(--bw-ground)]/60 opacity-70" : "bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)] hover:bg-[var(--bw-ground)]/70"
              )}
            >
              <div
                className={cn(
                  "h-8 w-8 shrink-0 rounded-full inline-flex items-center justify-center text-xs font-semibold",
                  s.done ? "bg-emerald-50 text-emerald-800" : "bg-[var(--bw-ink)] text-white"
                )}
              >
                {s.done ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <div className="min-w-0">
                <div className={cn("font-semibold text-sm", s.done && "line-through")}>{t(`${s.key}.title`)}</div>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{t(`${s.key}.desc`)}</p>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
