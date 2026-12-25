"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** A guest page that couldn't be fetched. The link may be fine, so it offers another try. */
export function LoadFailed() {
  const t = useTranslations("common");
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
      <p>{t("errors.generic")}</p>
      <Button variant="outline" onClick={() => window.location.reload()}>{t("retry")}</Button>
    </div>
  );
}
