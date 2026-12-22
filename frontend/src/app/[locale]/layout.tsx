import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import { Toaster } from "@/components/ui/toaster";
import { AttributionCapture } from "@/components/attribution-capture";
import { SiteAnalytics } from "@/components/site-analytics";
import { ClientMessages } from "@/i18n/client-messages";
import { notFound } from "next/navigation";
import { LOCALES, isLocale } from "@/i18n/locales";
import { SITE, SITE_DESCRIPTION, SITE_OG, SITE_TITLE } from "@/lib/site-metadata";
import "../globals.css";

// Geist Mono only sets small labels below the fold, so it isn't preloaded: the hero image gets the bandwidth first.
const GeistMono = localFont({
  src: "../../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
});

export const metadata: Metadata = {
  // iOS Safari otherwise turns emails and numbers into underlined links that break layouts.
  formatDetection: { email: false, telephone: false, address: false },
  metadataBase: new URL(SITE),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: SITE_OG,
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og.png?v=2"],
  },
};

// Middleware rewrites every page to /<locale>/..., so each locale prerenders and caches separately.
export function generateStaticParams() {
  return Object.keys(LOCALES).map((locale) => ({ locale }));
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans antialiased">
        <ClientMessages namespaces={["shell"]}>
          {children}
          <Toaster />
        </ClientMessages>
        <AttributionCapture />
        <SiteAnalytics />
      </body>
    </html>
  );
}
