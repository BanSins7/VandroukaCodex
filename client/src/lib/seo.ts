import type { Metadata } from "next";
import { headers } from "next/headers";
import { DEFAULT_LOCALE, type AppLocale, SUPPORTED_LOCALES, withLocale, isSupportedLocale } from "@/i18n/locales";
import ruMessages from "@/i18n/locales/ru/translation.json";
import beMessages from "@/i18n/locales/be/translation.json";
import enMessages from "@/i18n/locales/en/translation.json";
import zhMessages from "@/i18n/locales/zh/translation.json";

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const SITE_NAME = "Vandrouka";
const OPEN_GRAPH_LOCALES: Record<AppLocale, string> = {
  ru: "ru_BY",
  be: "be_BY",
  en: "en_US",
  zh: "zh_CN",
};

type SeoText = {
  title: string;
  description: string;
  keywords?: string[];
};
const SEO_MESSAGES: Record<AppLocale, Record<string, unknown>> = {
  ru: ruMessages,
  be: beMessages,
  en: enMessages,
  zh: zhMessages,
};

function message(locale: AppLocale, key?: string): string | undefined {
  if (!key) return undefined;
  const value = key
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        current && typeof current === "object"
          ? (current as Record<string, unknown>)[segment]
          : undefined,
      SEO_MESSAGES[locale],
    );
  return typeof value === "string" ? value : undefined;
}

export const SEO_TEXT: Record<AppLocale, SeoText> = {
  ru: {
    title: "Vandrouka - планировщик путешествий по Беларуси",
    description:
      "Vandrouka помогает планировать путешествия по Беларуси с AI-гидом: маршруты, карта, бюджет, группы, бронирование и PDF-экспорт.",
    keywords: ["Беларусь", "туризм", "маршруты", "путешествия", "AI-гид", "Vandrouka"],
  },
  en: {
    title: "Vandrouka - Belarus Travel Planner",
    description:
      "Plan trips around Belarus with AI Guide: routes, interactive map, budget estimates, group planning, booking tools and PDF export.",
    keywords: ["Belarus", "travel planner", "tourism", "route builder", "AI Guide", "Vandrouka"],
  },
  be: {
    title: "Vandrouka - планавальнік падарожжаў па Беларусі",
    description:
      "Vandrouka дапамагае планаваць падарожжы па Беларусі з AI-гідам: маршруты, карта, бюджэт, групы, браніраванне і PDF-экспарт.",
    keywords: ["Беларусь", "турызм", "маршруты", "падарожжы", "AI-гід", "Vandrouka"],
  },
  zh: {
    title: "Vandrouka - 白俄罗斯旅行规划器",
    description:
      "使用 AI 向导 规划白俄罗斯旅行：路线、互动地图、预算估算、团队规划、预订工具和 PDF 导出。",
    keywords: ["白俄罗斯", "旅行规划", "旅游", "路线生成器", "AI 向导", "Vandrouka"],
  },
};

export function localizedUrl(pathname = "/", locale: AppLocale = DEFAULT_LOCALE) {
  return `${SITE_URL}${withLocale(pathname, locale)}`;
}

export function alternateLanguages(pathname = "/") {
  return Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, localizedUrl(pathname, locale)])
  ) as Record<AppLocale, string>;
}

export function createPageMetadata(pathname: string, title?: string, description?: string, locale: AppLocale = DEFAULT_LOCALE): Metadata {
  const text = SEO_TEXT[locale];
  const pageTitle = title ? `${title} | ${SITE_NAME}` : text.title;
  const pageDescription = description ?? text.description;

  return {
    title: pageTitle,
    description: pageDescription,
    keywords: text.keywords,
    alternates: {
      canonical: localizedUrl(pathname, locale),
      languages: {
        ...alternateLanguages(pathname),
        "x-default": localizedUrl(pathname, DEFAULT_LOCALE),
      },
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url: localizedUrl(pathname, locale),
      title: pageTitle,
      description: pageDescription,
      locale: OPEN_GRAPH_LOCALES[locale],
      alternateLocale: SUPPORTED_LOCALES
        .filter((candidate) => candidate !== locale)
        .map((candidate) => OPEN_GRAPH_LOCALES[candidate]),
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME }],
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description: pageDescription,
      images: ["/opengraph-image"],
    },
  };
}

export async function createRequestPageMetadata(
  pathname: string,
  titleKey?: string,
  descriptionKey?: string,
): Promise<Metadata> {
  const locale = await requestAppLocale();
  return createPageMetadata(
    pathname,
    message(locale, titleKey),
    message(locale, descriptionKey),
    locale,
  );
}

export async function requestAppLocale(): Promise<AppLocale> {
  const headerLocale = (await headers()).get("x-vandrouka-locale");
  return isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;
}

export function siteJsonLd(locale: AppLocale = DEFAULT_LOCALE) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: SITE_NAME,
    url: SITE_URL,
    applicationCategory: "TravelApplication",
    operatingSystem: "Web",
    description: SEO_TEXT[locale].description,
    inLanguage: BROWSER_LANGUAGE_TAG(locale),
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EUR",
    },
    publisher: {
      "@type": "Organization",
      name: "Tourist Information Centre for Belarus",
    },
  };
}

function BROWSER_LANGUAGE_TAG(locale: AppLocale): string {
  return { ru: "ru-BY", be: "be-BY", en: "en-US", zh: "zh-CN" }[locale];
}
