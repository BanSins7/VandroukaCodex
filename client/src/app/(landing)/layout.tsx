import type { ReactNode } from "react";
import { headers } from "next/headers";
import { AppI18nProvider } from "@/components/AppI18nProvider";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import { siteJsonLd } from "@/lib/seo";

export default async function LandingLayout({ children }: { children: ReactNode }) {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-vandrouka-locale");
  const locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;
  const jsonLd = await siteJsonLd(locale);

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="/landing/landing.css" />
        <link rel="stylesheet" href="/landing/public-responsive.css" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body>
        <AppI18nProvider locale={locale}>{children}</AppI18nProvider>
      </body>
    </html>
  );
}
