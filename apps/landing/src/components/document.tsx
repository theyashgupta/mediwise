import { Inter, JetBrains_Mono } from "next/font/google";
import { contact } from "@mediwise/shared";
import type { ReactNode } from "react";
import { screenSrc } from "@/components/phone";
import { localePages, type Locale } from "@/config/messages";
import { restoreMotion, siteUrl } from "@/lib/site";
import { cn } from "@/lib/utils";
import "../app/globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: false,
});

const organization = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: contact.brand,
  legalName: contact.businessName,
  url: siteUrl,
  logo: `${siteUrl}/apple-touch-icon.png`,
  email: contact.email,
  telephone: contact.phone,
});

export function Document({
  locale,
  fontClassName,
  children,
}: {
  locale: Locale;
  fontClassName: string;
  children: ReactNode;
}) {
  return (
    <html
      lang={localePages[locale].lang}
      className={cn(inter.variable, jetbrainsMono.variable, fontClassName)}
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          as="image"
          href={screenSrc(locale, "report", "light")}
          media="(prefers-color-scheme: light)"
          fetchPriority="high"
        />
        <link
          rel="preload"
          as="image"
          href={screenSrc(locale, "report", "dark")}
          media="(prefers-color-scheme: dark)"
          fetchPriority="high"
        />
        <script dangerouslySetInnerHTML={{ __html: restoreMotion }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: organization }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
