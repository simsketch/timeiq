import { LocalizedClerkProvider } from "@/i18n/clerk-provider";
import { ClientMessages } from "@/i18n/client-messages";
import { MarketingShell } from "@/components/marketing-shell";

// Sign-in loads only on pages that use it; public pages skip its ~300 KB.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <LocalizedClerkProvider><ClientMessages namespaces={["shell", "meet"]}>{/* The shell renders here on the server: its footer reads copy the browser is not sent. */}<MarketingShell>{children}</MarketingShell></ClientMessages></LocalizedClerkProvider>;
}
