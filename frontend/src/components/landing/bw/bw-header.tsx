import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogoIcon } from "@/components/logo";
import { HeaderAuthLinks } from "@/components/landing/header-auth-links";

/** The Block week nav: logo, Compare, Pricing, then Sign in and the ink Start free. */
export function BwHeader({ pricingHref = "/pricing" }: { pricingHref?: string }) {
  const shell = useTranslations("shell");
  return (
    <header className="bw-wrap flex items-center justify-between gap-3 py-5">
      <Link href="/" className="flex items-center gap-2.5">
        <LogoIcon className="h-11 w-11" />
        <span className="bw-d text-[24px] font-extrabold tracking-[-0.04em]">TimeIQ</span>
      </Link>
      <nav className="flex items-center gap-1 sm:gap-6">
        <Link href="/compare" className="bw-d hidden text-[15px] font-semibold md:inline">{shell("compare")}</Link>
        <Link href={pricingHref} className="bw-d hidden text-[15px] font-semibold md:inline">{shell("pricing")}</Link>
        <HeaderAuthLinks variant="bw" />
      </nav>
    </header>
  );
}
