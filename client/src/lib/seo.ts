import type { Metadata } from "next";
import { headers } from "next/headers";
import { DEFAULT_LOCALE, type AppLocale, SUPPORTED_LOCALES, withLocale, isSupportedLocale } from "@/i18n/locales";
import ruMessages from "@/i18n/locales/ru/translation.json";
import beMessages from "@/i18n/locales/be/translation.json";
import enMessages from "@/i18n/locales/en/translation.json";
import zhMessages from "@/i18n/locales/zh/translation.json";

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const SITE_NAME = "BELTRIP";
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
    title: "BELTRIP — планировщик путешествий по Беларуси",
    description:
      "BELTRIP помогает планировать путешествия по Беларуси: каталог мест, маршруты, интерактивная карта, бюджет, группы и экспорт поездки.",
    keywords: ["Беларусь", "туризм", "маршруты", "путешествия", "BELTRIP"],
  },
  en: {
    title: "BELTRIP — Belarus Travel Planner",
    description:
      "Plan trips around Belarus with a place catalog, routes, interactive map, budget tools, group planning and trip export.",
    keywords: ["Belarus", "travel planner", "tourism", "route builder", "BELTRIP"],
  },
  be: {
    title: "BELTRIP — планавальнік падарожжаў па Беларусі",
    description:
      "BELTRIP дапамагае планаваць падарожжы па Беларусі: каталог месцаў, маршруты, карта, бюджэт, групы і экспарт паездкі.",
    keywords: ["Беларусь", "турызм", "маршруты", "падарожжы", "BELTRIP"],
  },
  zh: {
    title: "BELTRIP — 白俄罗斯旅行规划器",
    description:
      "使用地点目录、路线、互动地图、预算工具、团队规划和行程导出来规划白俄罗斯旅行。",
    keywords: ["白俄罗斯", "旅行规划", "旅游", "路线生成器", "BELTRIP"],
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

export async function createCmsRequestPageMetadata(
  pathname: string,
  slug: string,
  titleKey?: string,
  descriptionKey?: string,
): Promise<Metadata> {
  const locale = await requestAppLocale();
  let title = message(locale, titleKey);
  let description = message(locale, descriptionKey);

  try {
    const [{ getPayload }, configModule] = await Promise.all([
      import("payload"),
      import("@payload-config"),
    ]);
    const payload = await getPayload({ config: configModule.default });
    const result = await payload.find({
      collection: "pages",
      where: {
        and: [
          { slug: { equals: slug } },
          { status: { equals: "published" } },
        ],
      },
      limit: 1,
    });
    const page = result.docs[0];
    if (page) {
      title = page.metaTitle?.trim() || page.title?.trim() || title;
      description = page.metaDescription?.trim() || page.subtitle?.trim() || description;
    }
  } catch (error) {
    console.warn(`[seo] CMS metadata fallback for ${slug}`, error);
  }

  return createPageMetadata(pathname, title, description, locale);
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
      priceCurrency: "BYN",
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
