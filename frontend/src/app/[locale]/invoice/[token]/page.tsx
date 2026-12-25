"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClockLoader } from "@/components/ui/clock-loader";
import { InvoiceView } from "@/components/invoices/invoice-view";
import { LogoIcon } from "@/components/logo";
import { LoadFailed } from "@/components/booking/load-failed";
import { apiFetch, isOutage } from "@/lib/api";
import { API_BASE, PublicInvoice } from "@/lib/invoicing";

export default function PublicInvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing" | "failed">("loading");
  const t = useTranslations("invoiceView");

  useEffect(() => {
    apiFetch<PublicInvoice>(`/api/public/invoices/${token}`)
      .then((inv) => {
        setInvoice(inv);
        setState("ok");
      })
      .catch((e) => setState(isOutage(e) ? "failed" : "missing"));
  }, [token]);

  return (
    <div role="main" className="relative min-h-screen">
      <div className="aurora-bg aurora-bg-soft" aria-hidden />
      <div className="grain" aria-hidden />
      <div className="relative mx-auto max-w-3xl px-4 py-10 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LogoIcon />
            <span className="font-semibold">TimeIQ</span>
          </div>
          {state === "ok" && (
            <Button asChild>
              <a href={`${API_BASE}/api/public/invoices/${token}/pdf`} target="_blank" rel="noopener noreferrer">
                <Download className="h-4 w-4 mr-2" />
                {t("downloadPdf")}
              </a>
            </Button>
          )}
        </div>
        {state === "loading" && (
          <div className="flex justify-center py-20">
            <ClockLoader size="lg" label={t("loading")} />
          </div>
        )}
        {state === "failed" && <LoadFailed />}
        {state === "missing" && (
          <div className="rounded-2xl border bg-background p-10 text-center text-muted-foreground">
            {t("unavailable")}
          </div>
        )}
        {state === "ok" && invoice && <h1 className="sr-only">{t("title")} {invoice.number}</h1>}
        {state === "ok" && invoice && <InvoiceView invoice={invoice} />}
        <div className="flex items-center justify-center gap-2 pt-6 text-xs text-muted-foreground">
          <LogoIcon className="w-4 h-4" />
          <span>
            {t.rich("poweredBy", {
              timeiq: (chunks) => (
                <Link href="/?utm_source=invoice&utm_medium=powered_by" prefetch={false} className="font-medium text-foreground/80 hover:text-foreground">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </div>
      </div>
    </div>
  );
}
