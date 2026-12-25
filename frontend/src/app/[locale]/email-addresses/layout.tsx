import { LocalizedClerkProvider } from "@/i18n/clerk-provider";
import { ClientMessages } from "@/i18n/client-messages";

// Only this area's copy reaches the browser. Confirming an address needs the session.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <LocalizedClerkProvider><ClientMessages namespaces={["misc"]}>{children}</ClientMessages></LocalizedClerkProvider>;
}
