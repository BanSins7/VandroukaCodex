import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Manrope, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { LocaleBootstrap } from "@/components/LocaleBootstrap";
import { PWARegister } from "@/components/PWARegister";
import { CookieConsent } from "@/components/CookieConsent";
import { AppThemeProvider } from "@/components/AppThemeProvider";
import { AppI18nProvider } from "@/components/AppI18nProvider";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import { createPageMetadata, siteJsonLd } from "@/lib/seo";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import "leaflet/dist/leaflet.css";
import "../../styles/globals.scss";

const manrope = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-sans",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "cyrillic-ext"],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const baseMetadata = createPageMetadata("/");

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  ...baseMetadata,
  title: {
    default: "BELTRIP — Belarus Travel Planner",
    template: "%s | BELTRIP",
  },
  authors: [{ name: "BELTRIP" }],
  creator: "BELTRIP",
  robots: {
    index: true,
    follow: true,
  },
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.svg",
    apple: [{ url: "/favicon.svg", sizes: "any" }],
  },
  appleWebApp: {
    capable: true,
    title: "BELTRIP",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F5F3" },
    { media: "(prefers-color-scheme: dark)", color: "#151716" },
  ],
};

/**
 * Removes the service worker and the caches of an older generation once per browser.
 * The page reloads only when something was removed: for a new visitor a reload
 * would just repeat the first load.
 */
const STALE_WORKER_CLEANUP = `(function(){var g='15';try{if(localStorage.getItem('vandrouka.sw.generation')===g)return;var stale=false;var done=function(){try{localStorage.setItem('vandrouka.sw.generation',g);}catch(e){return;}if(stale)location.reload();};if(!('serviceWorker' in navigator)){done();return;}navigator.serviceWorker.getRegistrations().then(function(r){if(r.length)stale=true;return Promise.all(r.map(function(x){return x.unregister();}));}).then(function(){if('caches' in window)return caches.keys().then(function(k){if(k.length)stale=true;return Promise.all(k.map(function(n){return caches.delete(n);}));});}).then(done).catch(done);}catch(e){}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-vandrouka-locale");
  const locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;
  const jsonLd = await siteJsonLd(locale);

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: STALE_WORKER_CLEANUP,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('vandrouka.theme');var a=localStorage.getItem('vandrouka.accent')||'blue';if(a!=='blue'){a='blue';localStorage.setItem('vandrouka.accent','blue');localStorage.setItem('vandrouka.accent.v2','1');}var sys=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var t=(s==='light'||s==='dark')?s:sys;var p={blue:{light:['#4D7895','#3C637D','#E9F3FA','#274B60','rgba(77,120,149,.22)'],dark:['#9BC3DA','#B7D7E8','rgba(155,195,218,.16)','#D7ECF6','rgba(155,195,218,.30)']}};var r=document.documentElement;r.dataset.theme=t;r.dataset.accent=a;if(t==='dark')r.classList.add('dark');var c=p.blue[t];['--c-brand','--c-brand-hover','--c-brand-soft','--c-brand-text','--c-brand-ring','--c-chat-user-bg'].forEach(function(k,i){r.style.setProperty(k,c[i>4?0:i]);});}catch(e){}})();`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={`${manrope.variable} ${jetbrainsMono.variable} ${plusJakarta.variable}`}>
        <AppI18nProvider locale={locale}>
          <AppThemeProvider>
<LocaleBootstrap />
            <PWARegister />
            <CookieConsent />
            <AnalyticsProvider />
            {children}
          </AppThemeProvider>
        </AppI18nProvider>
      </body>
    </html>
  );
}
