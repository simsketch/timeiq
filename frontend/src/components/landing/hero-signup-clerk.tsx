"use client";

import { ClerkLoading, ClerkProvider, SignUp } from "@clerk/nextjs";
import { AuthFormSkeleton } from "@/components/auth-form-skeleton";
import { deDE, esES, frFR, itIT, jaJP, koKR, nlNL, ptBR, zhCN } from "@clerk/localizations";
import { useLocale } from "next-intl";

const LOCALIZATIONS: Record<string, typeof esES> = { es: esES, fr: frFR, de: deDE, pt: ptBR, it: itIT, nl: nlNL, ja: jaJP, ko: koKR, zh: zhCN };

/** Clerk's sign-up, in place in the hero. Hash routing keeps every step (code, Google return) on the homepage. */
export default function HeroSignUpClerk({ email }: { email?: string }) {
  const locale = useLocale();
  return (
    <ClerkProvider localization={LOCALIZATIONS[locale]}>
      <ClerkLoading><AuthFormSkeleton /></ClerkLoading>
      <SignUp
        routing="hash"
        forceRedirectUrl="/dashboard"
        signInUrl="/sign-in"
        initialValues={email ? { emailAddress: email } : undefined}
        appearance={{
          variables: { colorPrimary: "#141414", borderRadius: "0.75rem", fontSize: "15px" },
          elements: {
            rootBox: { width: "100%" },
            // The surrounding hero card supplies the surface; Clerk's own card goes flat inside it.
            cardBox: { width: "100%", maxWidth: "none", boxShadow: "none", border: "none", borderRadius: 0, background: "transparent", overflow: "visible" },
            card: { width: "100%", padding: "2px", background: "transparent", boxShadow: "none", border: "none", overflow: "visible" },
            header: { display: "none" },
            // Placeholders name each field; labels stay for screen readers only, to keep the hero short.
            formFieldLabelRow: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
            form: { gap: "12px" },
            footer: { display: "none" },
          },
        }}
      />
    </ClerkProvider>
  );
}
