import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

// Google returns here from the sign-up page's "Connect Google Calendar". Clerk finishes the sign-up (or signs in an
// existing account) and then goes to the redirectUrlComplete the button set: straight on to the calendar connect.
export default function SignUpCallbackPage() {
  const t = useTranslations("common");
  return (
    <main className="grid min-h-screen place-items-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" role="status" aria-label={t("loading")} />
      {/* Clerk's bot check mounts here if it needs to. */}
      <div id="clerk-captcha" />
      <AuthenticateWithRedirectCallback />
    </main>
  );
}
