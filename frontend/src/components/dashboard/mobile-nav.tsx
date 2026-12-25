"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import { useTranslations } from "next-intl";
import { Sidebar } from "@/components/dashboard/sidebar";
import { LogoIcon } from "@/components/logo";
import { cn } from "@/lib/utils";

export function MobileNav() {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [openedOn, setOpenedOn] = useState(pathname);

  // Navigating closes the menu (state adjusted during render, not in an effect).
  if (pathname !== openedOn) {
    setOpenedOn(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      {/* Top bar */}
      <header className="md:hidden sticky top-0 z-40 flex items-center justify-between px-4 h-16 glass rounded-none border-b border-white/20">
        <Link href="/" prefetch={false} className="flex items-center gap-2">
          <LogoIcon className="h-12 w-12" />
          <span className="text-xl font-semibold tracking-tight">TimeIQ</span>
        </Link>
        <div className="flex items-center gap-3">
          <UserButton />
          <button
            type="button"
            aria-label={t("openNavigation")}
            onClick={() => setOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-foreground/10 bg-background/60 text-foreground/80 hover:text-foreground hover:border-foreground/20 transition"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Backdrop */}
      <div
        onClick={() => setOpen(false)}
        aria-hidden
        className={cn(
          "md:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-sm transition-opacity duration-300",
          open ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
      />

      {/* Drawer */}
      <aside
        className={cn(
          "md:hidden fixed inset-y-0 left-0 z-50 w-[86%] max-w-[320px] p-3 transition-transform duration-300 ease-out",
          open ? "translate-x-0" : "-translate-x-full"
        )}
        aria-hidden={!open}
        // Off screen, its links must not take keyboard focus either.
        inert={!open}
      >
        <div className="relative h-full">
          <Sidebar onNavigate={() => setOpen(false)} />
          <button
            type="button"
            aria-label={t("closeNavigation")}
            onClick={() => setOpen(false)}
            className="absolute top-5 right-5 z-20 inline-flex h-9 w-9 items-center justify-center rounded-[var(--bw-r-chip)] bg-[var(--bw-ground)] text-[var(--bw-ink)] shadow-[inset_0_0_0_1.5px_var(--bw-line),inset_0_-3px_0_var(--bw-line)]"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-7 left-7 z-20">
            <UserButton />
          </div>
        </div>
      </aside>
    </>
  );
}
