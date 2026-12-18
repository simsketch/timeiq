import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";

// Google returns here from the sign-up page's "Connect Google Calendar". Clerk finishes the sign-up (or signs in an
// existing account) and then goes to the redirectUrlComplete the button set: straight on to the calendar connect.
export default function SignUpCallbackPage() {
  return (
    <main className="grid min-h-screen place-items-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Signing you in" />
      {/* Clerk's bot check mounts here if it needs to. */}
      <div id="clerk-captcha" />
      <AuthenticateWithRedirectCallback />
    </main>
  );
}
