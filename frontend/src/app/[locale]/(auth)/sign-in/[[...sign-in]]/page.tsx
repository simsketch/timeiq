import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import { SchedulingStory } from "@/components/landing/scheduling-story";

export default function SignInPage() {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  return (
    <div className="min-h-screen bg-[#f7f5f0] text-[#20201e]">
      <header className="mx-auto max-w-5xl px-5 py-3 sm:px-8">
        <Link href="/" className="inline-flex items-center gap-2.5" aria-label={t("home")}><LogoIcon className="h-9 w-9" /><span className="text-[23px] font-semibold tracking-tight">TimeIQ</span></Link>
      </header>
      <main className="mx-auto grid max-w-5xl items-center gap-8 px-5 pb-12 pt-4 sm:px-8 lg:grid-cols-[400px_minmax(0,22rem)] lg:justify-center lg:gap-14 lg:pt-12">
        <section aria-label={t("signIn.label")} className="min-w-0 rounded-[1.6rem] border border-[#e4dfd4] bg-white p-5 shadow-[0_20px_60px_-35px_rgba(49,37,18,0.35)] sm:p-6">
          <SignIn signUpUrl="/#start" appearance={{ elements: {
            rootBox: { width: "100%" },
            cardBox: { width: "100%", maxWidth: "none", boxShadow: "none" },
            card: { width: "100%", border: "none", background: "transparent", padding: 0, boxShadow: "none" },
            footer: { background: "transparent" },
          } }} />
          <p className="mt-5 border-t border-[#eeece6] pt-5 text-center text-xs leading-relaxed text-[#69695f]">{t("signIn.newHere")} <Link href="/#start" className="font-semibold text-[#98410d] underline-offset-2 hover:underline">{t("signUp.tryEverything")}</Link></p>
          <div className="mt-4 flex justify-center gap-5 text-xs text-[#69695f]"><Link href="/privacy">{shell("privacy")}</Link><Link href="/terms">{shell("terms")}</Link></div>
        </section>
        {/* The chat demo, small, as a reminder of what's on the other side of sign-in. */}
        <aside className="mx-auto w-full max-w-[22rem] min-w-0 text-[13px]" aria-hidden="true"><SchedulingStory /></aside>
      </main>
    </div>
  );
}
