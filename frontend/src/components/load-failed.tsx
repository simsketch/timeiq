"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** In place of a list that didn't load, which would otherwise read as an empty one. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  const tc = useTranslations("common");
  const [busy, setBusy] = useState(false);
  return (
    <div role="alert" className="space-y-4 rounded-[var(--bw-r-card)] bg-[var(--bw-base)] px-6 py-12 text-center">
      <p>{message}</p>
      <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); await onRetry(); setBusy(false); }}>{tc("retry")}</Button>
    </div>
  );
}
