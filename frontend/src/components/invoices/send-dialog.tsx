"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { splitEmails } from "@/components/clients/email-chips";

const COPY_KEY = "timeiq:send-copy-to-me";

/**
 * Confirms a send or reminder and lets the user choose which of the client's
 * billing addresses receive it. Every address starts checked.
 */
export function SendDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  billingEmails,
  senderEmail,
  senderName,
  clientName,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  billingEmails: string | null;
  /** Shown beside "Send me a copy"; the copy is a BCC of the same email. */
  senderEmail?: string;
  /** Who the invoice is from; editable here, since one person may bill as several businesses. */
  senderName: string;
  clientName: string;
  busy: boolean;
  onConfirm: (recipients: string[], copyMe: boolean, senderName: string, rememberForClient: boolean) => void;
}) {
  const t = useTranslations("invoices.send");
  const tc = useTranslations("common");
  const all = splitEmails(billingEmails);
  const [chosen, setChosen] = useState<string[]>(all);
  const [from, setFrom] = useState(senderName);
  const [remember, setRemember] = useState(false);
  // Remember the copy preference per browser; storage can be unavailable
  // (and is absent during server rendering, where the dialog is closed anyway).
  const [copyMe, setCopyMe] = useState(() => {
    try {
      return localStorage.getItem(COPY_KEY) !== "0";
    } catch {
      return true;
    }
  });

  function setCopy(next: boolean) {
    setCopyMe(next);
    try {
      localStorage.setItem(COPY_KEY, next ? "1" : "0");
    } catch {}
  }

  // Reset to everyone each time the dialog opens (or the list changes while open).
  const resetKey = open ? billingEmails : null;
  const [resetFor, setResetFor] = useState(resetKey);
  if (resetKey !== resetFor) {
    setResetFor(resetKey);
    if (open) {
      setChosen(splitEmails(billingEmails));
      setFrom(senderName);
      setRemember(false);
    }
  }

  const toggle = (email: string) =>
    setChosen((c) => (c.includes(email) ? c.filter((e) => e !== email) : [...c, email]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
          <label htmlFor="send-as" className="block text-sm font-medium">{t("sendingAs")}</label>
          <input
            id="send-as"
            value={from}
            maxLength={255}
            onChange={(e) => setFrom(e.target.value)}
            className="h-10 w-full rounded-md border bg-background px-3 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p className="text-xs text-muted-foreground">{t("sendingAsHint")}</p>
          {from.trim() && from.trim() !== senderName && (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-primary" />
              {t("rememberForClient", { client: clientName })}
            </label>
          )}
        </div>
        <fieldset className="space-y-1 py-2">
          <legend className="mb-2 text-sm font-medium">{t("sendTo")}</legend>
          {all.map((email) => (
            <label
              key={email}
              className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted/60"
            >
              <input
                type="checkbox"
                checked={chosen.includes(email)}
                onChange={() => toggle(email)}
                className="h-4 w-4 accent-primary"
              />
              <span className="truncate">{email}</span>
            </label>
          ))}
        </fieldset>
        <label className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            checked={copyMe}
            onChange={(e) => setCopy(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          <span className="min-w-0">
            {t("copyMe")}
            {senderEmail && (
              <span className="block truncate text-xs text-muted-foreground">
                {t("bcc", { email: senderEmail })}
              </span>
            )}
          </span>
        </label>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {tc("cancel")}
          </Button>
          <Button onClick={() => onConfirm(chosen, copyMe, from.trim(), remember)} disabled={busy || chosen.length === 0 || !from.trim()}>
            {chosen.length > 1 ? t("confirmTo", { label: confirmLabel, count: chosen.length }) : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
