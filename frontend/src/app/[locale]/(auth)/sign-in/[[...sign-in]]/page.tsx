import { ClerkLoading, SignIn } from "@clerk/nextjs";
import { AuthFormSkeleton } from "@/components/auth-form-skeleton";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import { HeaderAuthLinks } from "@/components/landing/header-auth-links";
import { SchedulingStory } from "@/components/landing/scheduling-story";

// Sign-in wears the homepage hero: same clock still, same nav, and the card where the sign-up card sits.
export default function SignInPage() {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  return (
    <div className="relative min-h-screen overflow-x-clip">
      <header className="landing-nav absolute inset-x-0 top-0 z-50" style={{ color: "#141414" }}>
        <div className="relative container mx-auto px-4 sm:px-6 lg:px-10 py-4 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5" aria-label={t("home")}>
            <LogoIcon />
            <span className="text-lg sm:text-xl font-semibold tracking-tight text-inherit">TimeIQ</span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-2"><HeaderAuthLinks onDark /></div>
        </div>
      </header>
      <main className="ch">
        <div className="ch-stage">
          <picture>
            <source media="(max-width: 767px)" sizes="100vw" srcSet="/clock/poster-portrait.webp 990w, /clock/poster-portrait-1320.webp 1320w" />
            <img src="/clock/poster.webp" srcSet="/clock/poster.webp 1920w, /clock/poster-2880.webp 2880w" sizes="100vw" alt="" className="ch-media" aria-hidden fetchPriority="high" />
          </picture>
          <div aria-hidden className="ch-scrim" />
          <div className="ch-beat ch-intro ch-intro--side" data-on="">
            <h1 className="ch-h1 text-[2.6rem] sm:text-5xl xl:text-[4rem] font-semibold leading-[1.02] tracking-[-0.035em] text-balance">
              {/* Its own headline, so arriving from the look-alike homepage visibly changes the page. */}
              <span className="block">{t("signIn.welcome")}</span>
              <span className="block text-[#b84705]">{t("signIn.label")}</span>
            </h1>
            <p className="mt-5 max-w-[27rem] text-[16px] sm:text-[17px] font-medium leading-[1.45] text-[#27272a] text-pretty">{t("intro")}</p>
            {/* The chat demo, small, only where the screen has room for it beside the copy. */}
            <div className="ch-story mt-6 max-w-[22rem] text-[13px] pointer-events-auto" aria-hidden="true"><SchedulingStory /></div>
            <section aria-label={t("signIn.label")} className="ch-signup mt-5 w-full max-w-[29rem] pointer-events-auto">
              <ClerkLoading><AuthFormSkeleton /></ClerkLoading>
              <SignIn signUpUrl="/#start" appearance={{ elements: {
                rootBox: { width: "100%" },
                cardBox: { width: "100%", maxWidth: "none", boxShadow: "none", overflow: "visible" },
                // Clerk clips at the card edge; a little room keeps button borders and the "Last used" badge whole.
                card: { width: "100%", border: "none", background: "transparent", padding: "10px 4px 0", boxShadow: "none", overflow: "visible" },
                footer: { background: "transparent" },
              } }} />
              <p className="mt-4 border-t border-black/[0.06] pt-4 text-center text-xs leading-relaxed text-[#52525b]">{t("signIn.newHere")} <Link href="/#start" className="font-semibold text-[#b84705] underline-offset-2 hover:underline">{t("signUp.tryEverything")}</Link></p>
              <div className="mt-3 flex justify-center gap-5 text-xs text-[#52525b]"><Link href="/privacy">{shell("privacy")}</Link><Link href="/terms">{shell("terms")}</Link></div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
