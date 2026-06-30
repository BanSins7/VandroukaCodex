import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Manrope, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { LocaleBootstrap } from "@/components/LocaleBootstrap";
import { PWARegister } from "@/components/PWARegister";
import { AppThemeProvider } from "@/components/AppThemeProvider";
import { createPageMetadata, siteJsonLd } from "@/lib/seo";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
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
    default: "Vandrouka - Belarus Travel Planner",
    template: "%s | Vandrouka",
  },
  authors: [{ name: "Vandrouka" }],
  creator: "Vandrouka",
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
    title: "Vandrouka",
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

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-vandrouka-locale");
  const locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var g='14';try{if(localStorage.getItem('vandrouka.sw.generation')===g)return;var done=function(){try{localStorage.setItem('vandrouka.sw.generation',g);}catch(e){}location.reload();};if(!('serviceWorker' in navigator)){done();return;}navigator.serviceWorker.getRegistrations().then(function(r){return Promise.all(r.map(function(x){return x.unregister();}));}).then(function(){if('caches' in window)return caches.keys().then(function(k){return Promise.all(k.map(function(n){return caches.delete(n);}));});}).then(done).catch(done);}catch(e){}})();`,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('vandrouka.theme');var a=localStorage.getItem('vandrouka.accent')||'blue';var av=localStorage.getItem('vandrouka.accent.v2');if(av!=='1'&&(!a||a==='coral')){a='blue';localStorage.setItem('vandrouka.accent','blue');localStorage.setItem('vandrouka.accent.v2','1');}var sys=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var t=(s==='light'||s==='dark')?s:sys;var p={coral:{light:['#F45B35','#D94A2B','#FFE3D8','#8E2E1B','rgba(244,91,53,.22)'],dark:['#FF6A3D','#FF7A4D','rgba(255,106,61,.16)','#FFD0BF','rgba(255,106,61,.30)']},teal:{light:['#2F8F83','#24746B','#DDF1ED','#17524B','rgba(47,143,131,.22)'],dark:['#63C7BA','#86D8CF','rgba(99,199,186,.16)','#C9F3ED','rgba(99,199,186,.30)']},blue:{light:['#4D7895','#3C637D','#E9F3FA','#274B60','rgba(77,120,149,.22)'],dark:['#9BC3DA','#B7D7E8','rgba(155,195,218,.16)','#D7ECF6','rgba(155,195,218,.30)']},plum:{light:['#8A5A78','#724863','#F2E5ED','#5A324A','rgba(138,90,120,.22)'],dark:['#D6A3C2','#E4BDD2','rgba(214,163,194,.16)','#F3D7E7','rgba(214,163,194,.30)']},olive:{light:['#6E873C','#596F30','#E8F0D8','#40551F','rgba(110,135,60,.22)'],dark:['#B8D47A','#CCE794','rgba(184,212,122,.16)','#E8F5C6','rgba(184,212,122,.30)']}};var r=document.documentElement;r.dataset.theme=t;r.dataset.accent=a;if(t==='dark')r.classList.add('dark');var c=(p[a]||p.blue)[t];['--c-brand','--c-brand-hover','--c-brand-soft','--c-brand-text','--c-brand-ring','--c-chat-user-bg'].forEach(function(k,i){r.style.setProperty(k,c[i>4?0:i]);});}catch(e){}})();`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd()) }}
        />
      </head>
      <body className={`${manrope.variable} ${jetbrainsMono.variable} ${plusJakarta.variable}`}>
        <AppThemeProvider>
          <LocaleBootstrap />
          <PWARegister />
          {children}
        </AppThemeProvider>
      </body>
    </html>
  );
}
