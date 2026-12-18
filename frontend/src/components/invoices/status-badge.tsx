import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { InvoiceStatus } from "@/lib/invoicing";

const CLASSES: Record<InvoiceStatus, string> = {
  draft: "rounded-[12px] border-transparent bg-slate-100 text-slate-800 hover:bg-slate-100",
  sent: "rounded-[12px] border-transparent bg-blue-50 text-blue-800 hover:bg-blue-50",
  paid: "rounded-[12px] border-transparent bg-emerald-50 text-emerald-800 hover:bg-emerald-50",
  void: "rounded-[12px] border-transparent bg-rose-50 text-rose-800 hover:bg-rose-50",
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const t = useTranslations("invoiceView.status");
  return <Badge className={CLASSES[status]}>{t(status)}</Badge>;
}
