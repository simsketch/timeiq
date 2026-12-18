/* eslint-disable @next/next/no-html-link-for-pages -- full page loads into the Clerk pages are deliberate (see HeaderAuthLinks) */
import { ClerkLoading, SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AuthFormSkeleton } from "@/components/auth-form-skeleton";
import { LogoIcon } from "@/components/logo";
import { bwFonts } from "@/components/landing/bw/fonts";
import "@/components/landing/bw/bw.css";

// Its own headline, so arriving from the homepage visibly changes the page.
export default function SignInPage() {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  return (
    <div className={`bw ${bwFonts} min-h-screen`}>
      <header className="bw-wrap flex items-center justify-between gap-3 py-5">
        <Link href="/" className="flex items-center gap-2.5" aria-label={t("home")}>
          <LogoIcon className="h-11 w-11" />
          <span className="bw-d text-[22px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
        </Link>
        <a href="/sign-up" className="bw-btn bw-btn--ink bw-btn--sm">{shell("startFree")}</a>
      </header>
      <main className="bw-wrap pb-16">
        <section className="bw-tray grid items-center gap-10 p-5 sm:p-10 lg:grid-cols-[1fr_440px] lg:p-14">
          <div className="flex flex-col gap-5">
            <h1 className="bw-h1">
              <span className="block">{t("signIn.welcome")}</span>{" "}
              <span className="block text-[var(--bw-muted)]">{t("signIn.label")}</span>
            </h1>
            <p className="bw-sub max-w-[27rem] text-[18px] leading-7">{t("intro")}</p>
          </div>
          <section aria-label={t("signIn.label")} className="bw-card p-5 sm:p-7">
            <ClerkLoading><AuthFormSkeleton /></ClerkLoading>
            <SignIn signUpUrl="/sign-up" appearance={{
              variables: { colorPrimary: "#111318", borderRadius: "12px", fontSize: "15px" },
              elements: {
                rootBox: { width: "100%" },
                cardBox: { width: "100%", maxWidth: "none", boxShadow: "none", overflow: "visible" },
                card: { width: "100%", border: "none", background: "transparent", padding: "4px 2px 0", boxShadow: "none", overflow: "visible" },
                footer: { background: "transparent" },
              },
            }} />
            <p className="mt-4 border-t border-[var(--bw-line)] pt-4 text-center text-[13px] leading-5 text-[var(--bw-muted)]">
              {t("signIn.newHere")} <a href="/sign-up" className="font-semibold text-[var(--bw-ink)] underline-offset-2 hover:underline">{t("signUp.tryEverything")}</a>
            </p>
            <div className="mt-3 flex justify-center gap-5 text-[13px] text-[var(--bw-muted)]"><Link href="/privacy">{shell("privacy")}</Link><Link href="/terms">{shell("terms")}</Link></div>
          </section>
        </section>
      </main>
    </div>
  );
}
