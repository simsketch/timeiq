"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useTranslations } from "next-intl";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  ShieldCheck,
  LayoutDashboard,
  Calendar,
  Clock,
  CalendarDays,
  BookOpen,
  Settings,
  Timer,
  Users,
  Receipt,
  UsersRound,
} from "lucide-react";
import type { Messages } from "next-intl";
import { LogoIcon } from "@/components/logo";

const routes: { label: keyof Messages["nav"]; icon: typeof Settings; href: string; invoicing?: boolean; admin?: boolean }[] = [
  // label is a key in the "nav" messages.
  { label: "home", icon: LayoutDashboard, href: "/dashboard" },
  { label: "bookingPage", icon: Calendar, href: "/event-types" },
  { label: "availability", icon: Clock, href: "/availability" },
  { label: "calendars", icon: CalendarDays, href: "/calendars" },
  { label: "bookings", icon: BookOpen, href: "/bookings" },
  { label: "meetings", icon: UsersRound, href: "/meetings" },
  { label: "time", icon: Timer, href: "/time", invoicing: true },
  { label: "clients", icon: Users, href: "/clients", invoicing: true },
  { label: "invoices", icon: Receipt, href: "/invoices", invoicing: true },
  { label: "settings", icon: Settings, href: "/settings" },
  { label: "admin", icon: ShieldCheck, href: "/admin", admin: true },
];

/** Time tracking and invoicing show only for accounts they're switched on for. */
function useAccountFeatures() {
  const { getToken, isLoaded } = useAuth();
  const [enabled, setEnabled] = useState({ invoicing: false, admin: false });
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        const me = await apiFetch<{ invoicing_enabled?: boolean; is_admin?: boolean }>("/api/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!cancelled) setEnabled({ invoicing: !!me.invoicing_enabled, admin: !!me.is_admin });
      } catch {
        // Hidden stays hidden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded]);
  return enabled;
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const features = useAccountFeatures();
  const visible = routes.filter((r) => (!r.invoicing || features.invoicing) && (!r.admin || features.admin));

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[var(--bw-r-tray)] bg-[var(--bw-base)] text-[var(--bw-ink)]">
      <div className="relative z-10 flex h-full min-h-0 flex-col py-7">
        <div className="px-6 mb-5">
          <Link href="/" prefetch={false} onClick={onNavigate} className="flex items-center gap-2.5">
            <LogoIcon className="h-14 w-14 shrink-0 rounded-[24%]" />
            <span className="font-[family-name:var(--bw-display)] text-[26px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
          </Link>
        </div>

        <nav aria-label={t("mainNavigation")} className="sidebar-scroll flex-1 min-h-0 overflow-y-auto px-3 space-y-0.5">
          {visible.map((route) => {
            const isActive = pathname === route.href || pathname.startsWith(`${route.href}/`);
            return (
              <div key={route.href} className={route.href === "/settings" ? "mt-3! border-t-[1.5px] border-[var(--bw-line)] pt-3" : undefined}>
                {route.href === "/settings" && <p className="px-4 pb-2 pt-2 text-xs font-semibold text-[var(--bw-muted)]">{t("workspace")}</p>}
                {route.href === "/event-types" && <p className="px-4 pb-1.5 pt-4 text-xs font-semibold text-[var(--bw-muted)]">{t("scheduling")}</p>}
                {route.href === "/time" && <p className="px-4 pb-1.5 pt-4 text-xs font-semibold text-[var(--bw-muted)]">{t("timeInvoicing")}</p>}
                <Link
                  href={route.href}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-[var(--bw-r-chip)] px-4 pb-[9px] pt-[7px] text-[15px] font-semibold transition-colors",
                    isActive
                      ? "bg-[var(--bw-ground)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)]"
                      : "text-[#4b5060] hover:bg-[#eceef1] hover:text-[var(--bw-ink)]"
                  )}
                >
                  <route.icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.4 : 2} />
                  <span>{t(route.label)}</span>
                </Link>
              </div>
            );
          })}
        </nav>
        {/* Room for the account button the layout pins here. */}
        <div className="h-14" />
      </div>
    </div>
  );
}
