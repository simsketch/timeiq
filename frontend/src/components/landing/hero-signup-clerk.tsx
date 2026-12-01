"use client";

import { ClerkProvider, SignUp } from "@clerk/nextjs";
import { deDE, esES, frFR } from "@clerk/localizations";
import { useLocale } from "next-intl";

const LOCALIZATIONS: Record<string, typeof esES> = { es: esES, fr: frFR, de: deDE };

/** Clerk's sign-up, in place in the hero. Hash routing keeps every step (code, Google return) on the homepage. */
export default function HeroSignUpClerk({ email }: { email?: string }) {
  const locale = useLocale();
  return (
    <ClerkProvider localization={LOCALIZATIONS[locale]}>
      <SignUp
        routing="hash"
        forceRedirectUrl="/dashboard"
        signInUrl="/sign-in"
        initialValues={email ? { emailAddress: email } : undefined}
        appearance={{
          layout: { socialButtonsVariant: "blockButton" },
          variables: { colorPrimary: "#141414", borderRadius: "0.75rem", fontSize: "15px" },
          elements: {
            rootBox: { width: "100%" },
            cardBox: { width: "100%", maxWidth: "none", boxShadow: "0 12px 40px -16px rgb(0 0 0 / 0.35)", borderRadius: "1.1rem" },
            card: { width: "100%", padding: "18px 20px", background: "rgb(255 255 255 / 0.92)", boxShadow: "none" },
            header: { display: "none" },
            // Placeholders name each field; labels stay for screen readers only, to keep the hero short.
            formFieldLabelRow: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
            form: { gap: "12px" },
            // Clerk stacks these on narrow cards; side by side keeps the card short enough for small phones.
            socialButtons: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" },
            formFieldRow__name: { display: "flex", flexDirection: "row", gap: "8px" },
            footer: { display: "none" },
          },
        }}
      />
    </ClerkProvider>
  );
}
