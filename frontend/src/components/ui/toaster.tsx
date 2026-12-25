"use client";

import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";
import { useToast } from "@/components/ui/use-toast";
import { setErrorTexts } from "@/lib/api";
import { useEffect } from "react";
import { useTranslations } from "next-intl";

export function Toaster() {
  const { toasts } = useToast();
  const t = useTranslations("common");
  useEffect(() => setErrorTexts({ offline: t("errors.offline"), failed: t("errors.generic") }), [t]);

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose aria-label={t("close")} />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}
