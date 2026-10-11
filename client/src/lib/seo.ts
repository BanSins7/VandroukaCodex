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

type CmsSeoContext = {
  siteName?: string;
  defaultTitle?: string;
  defaultDescription?: string;
  defaultOgImage?: string;
  companyLegalName?: string;
  contactEmail?: string;
  phone?: string;
  address?: string;
  legalAddress?: string;
  unp?: string;
  translations: Record<string, string>;
};

const CMS_TEXT_FIELD_BY_LOCALE: Record<AppLocale, string> = {
  ru: "value_ru",
  be: "value_be",
  en: "value_en",
  zh: "value_zh",
};

function textValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function publishableCmsMediaUrl(value: Record<string, unknown> | undefined) {
  if (!value) return "";
  const url = textValue(value.url);
  const rightsStatus = textValue(value.rights_status);
  const verifiedAt = textValue(value.verified_at);
  const sourceUrl = textValue(value.source_url);
  const license = textValue(value.license);
  const attribution = textValue(value.attribution);
  if (!url || rightsStatus === "review") return "";
  if (rightsStatus === "permission" && (!verifiedAt || !sourceUrl)) return "";
  if (rightsStatus === "licensed" && (!verifiedAt || !sourceUrl || !license || !attribution)) return "";
  return url;
}

type TimedCacheEntry<T> = {
  value?: T;
  expiresAt: number;
  inflight?: Promise<T>;
};

type CmsPageSeo = {
  title?: string;
  description?: string;
};

const CMS_SEO_CACHE_TTL_MS = Math.max(
  1_000,
  Number.parseInt(process.env.CMS_SEO_CACHE_TTL_MS ?? "30000", 10) || 30_000,
);
const CMS_SEO_CACHE_MAX_ENTRIES = 64;
const cmsSeoCache = new Map<string, TimedCacheEntry<unknown>>();

function trimSeoCache() {
  while (cmsSeoCache.size > CMS_SEO_CACHE_MAX_ENTRIES) {
    const oldestKey = cmsSeoCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    cmsSeoCache.delete(oldestKey);
  }
}

async function cachedSeoValue<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const cached = cmsSeoCache.get(key) as TimedCacheEntry<T> | undefined;
  if (cached?.value !== undefined && cached.expiresAt > now) {
    return cached.value;
  }
  if (cached?.inflight) return cached.inflight;

  const entry: TimedCacheEntry<T> = cached ?? { expiresAt: 0 };
  const inflight = loader()
    .then((value) => {
      entry.value = value;
      entry.expiresAt = Date.now() + CMS_SEO_CACHE_TTL_MS;
      entry.inflight = undefined;
      cmsSeoCache.delete(key);
      cmsSeoCache.set(key, entry as TimedCacheEntry<unknown>);
      trimSeoCache();
      return value;
    })
    .catch((error) => {
      entry.inflight = undefined;
      if (entry.value === undefined) cmsSeoCache.delete(key);
      throw error;
    });

  entry.inflight = inflight;
  cmsSeoCache.set(key, entry as TimedCacheEntry<unknown>);
  trimSeoCache();
  return inflight;
}

async function loadCmsSeoContext(locale: AppLocale): Promise<CmsSeoContext> {
  try {
    const [{ getPayload }, configModule] = await Promise.all([
      import("payload"),
      import("@payload-config"),
    ]);
    const payload = await getPayload({ config: configModule.default });

    const [settingsResult, textsResult, ogMediaResult] = await Promise.all([
      payload.find({
        collection: "site-settings",
        overrideAccess: true,
        where: {
          and: [
            { singleton_key: { equals: "main" } },
            { status: { equals: "published" } },
          ],
        },
        sort: "-updatedAt",
        limit: 1,
        pagination: false,
      }),
      payload.find({
        collection: "site-texts",
        overrideAccess: true,
        where: { status: { equals: "published" } },
        limit: 1000,
        pagination: false,
      }),
      payload.find({
        collection: "site-media",
        overrideAccess: true,
        where: {
          and: [
            { slot_key: { equals: "seo.default-og" } },
            { status: { equals: "published" } },
            { rights_status: { not_equals: "review" } },
          ],
        },
        sort: "-updatedAt",
        limit: 1,
        pagination: false,
      }),
    ]);

    const settings = settingsResult.docs[0] as unknown as Record<string, unknown> | undefined;
    const valueField = CMS_TEXT_FIELD_BY_LOCALE[locale];
    const translations: Record<string, string> = {};
    for (const doc of textsResult.docs as unknown[]) {
      const row = doc as Record<string, unknown>;
      const key = textValue(row.key);
      if (!key) continue;
      const localized = textValue(row[valueField]) || (locale === "ru" ? textValue(row.value_ru) : "");
      if (localized) translations[key] = localized;
    }

    const ogMedia = ogMediaResult.docs[0] as unknown as Record<string, unknown> | undefined;
    return {
      siteName: textValue(settings?.site_name) || undefined,
      defaultTitle:
        textValue(settings?.[`seo_title_${locale}`]) ||
        (locale === "ru" ? textValue(settings?.seo_title_ru) : "") ||
        undefined,
      defaultDescription:
        textValue(settings?.[`seo_description_${locale}`]) ||
        (locale === "ru" ? textValue(settings?.seo_description_ru) : "") ||
        undefined,
      defaultOgImage: publishableCmsMediaUrl(ogMedia) || textValue(settings?.default_og_image) || undefined,
      companyLegalName: textValue(settings?.company_legal_name) || undefined,
      contactEmail: textValue(settings?.contact_email) || undefined,
      phone: textValue(settings?.phone) || undefined,
      address: textValue(settings?.address) || undefined,
      legalAddress: textValue(settings?.legal_address) || undefined,
      unp: textValue(settings?.unp) || undefined,
      translations,
    };
  } catch (error) {
    console.warn("[seo] CMS site settings fallback", error);
    return { translations: {} };
  }
}

async function readCmsSeoContext(locale: AppLocale): Promise<CmsSeoContext> {
  return cachedSeoValue(`context:${locale}`, () => loadCmsSeoContext(locale));
}

async function loadCmsPageSeo(locale: AppLocale, slug: string): Promise<CmsPageSeo> {
  try {
    const [{ getPayload }, configModule] = await Promise.all([
      import("payload"),
      import("@payload-config"),
    ]);
    const payload = await getPayload({ config: configModule.default });
    const result = await payload.find({
      collection: "pages",
      overrideAccess: true,
      where: {
        and: [
          { slug: { equals: slug } },
          { locale: { equals: locale } },
          { status: { equals: "published" } },
        ],
      },
      limit: 1,
      pagination: false,
    });
    const page = result.docs[0];
    return page
      ? {
          title: page.metaTitle?.trim() || page.title?.trim() || undefined,
          description: page.metaDescription?.trim() || page.subtitle?.trim() || undefined,
        }
      : {};
  } catch (error) {
    console.warn(`[seo] CMS metadata fallback for ${slug}`, error);
    return {};
  }
}

async function readCmsPageSeo(locale: AppLocale, slug: string): Promise<CmsPageSeo> {
  return cachedSeoValue(`page:${locale}:${slug}`, () => loadCmsPageSeo(locale, slug));
}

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

export function createPageMetadata(
  pathname: string,
  title?: string,
  description?: string,
  locale: AppLocale = DEFAULT_LOCALE,
  cms?: Omit<CmsSeoContext, "translations">,
): Metadata {
  const text = SEO_TEXT[locale];
  const siteName = cms?.siteName || SITE_NAME;
  const defaultTitle = cms?.defaultTitle || text.title;
  const pageTitle = title ? `${title} | ${siteName}` : defaultTitle;
  const pageDescription = description ?? cms?.defaultDescription ?? text.description;
  const ogImage = cms?.defaultOgImage || "/opengraph-image";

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
      siteName,
      url: localizedUrl(pathname, locale),
      title: pageTitle,
      description: pageDescription,
      locale: OPEN_GRAPH_LOCALES[locale],
      alternateLocale: SUPPORTED_LOCALES
        .filter((candidate) => candidate !== locale)
        .map((candidate) => OPEN_GRAPH_LOCALES[candidate]),
      images: [{ url: ogImage, width: 1200, height: 630, alt: siteName }],
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description: pageDescription,
      images: [ogImage],
    },
  };
}

export async function createRequestPageMetadata(
  pathname: string,
  titleKey?: string,
  descriptionKey?: string,
): Promise<Metadata> {
  const locale = await requestAppLocale();
  const cms = await readCmsSeoContext(locale);
  return createPageMetadata(
    pathname,
    (titleKey && cms.translations[titleKey]) || message(locale, titleKey),
    (descriptionKey && cms.translations[descriptionKey]) || message(locale, descriptionKey),
    locale,
    cms,
  );
}

export async function createCmsRequestPageMetadata(
  pathname: string,
  slug: string,
  titleKey?: string,
  descriptionKey?: string,
): Promise<Metadata> {
  const locale = await requestAppLocale();
  const cms = await readCmsSeoContext(locale);
  let title = (titleKey && cms.translations[titleKey]) || message(locale, titleKey);
  let description = (descriptionKey && cms.translations[descriptionKey]) || message(locale, descriptionKey);

  const pageSeo = await readCmsPageSeo(locale, slug);
  title = pageSeo.title || title;
  description = pageSeo.description || description;

  return createPageMetadata(pathname, title, description, locale, cms);
}

export async function requestAppLocale(): Promise<AppLocale> {
  const headerLocale = (await headers()).get("x-vandrouka-locale");
  return isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;
}

export async function siteJsonLd(locale: AppLocale = DEFAULT_LOCALE) {
  const cms = await readCmsSeoContext(locale);
  const siteName = cms.siteName || SITE_NAME;
  const organizationName = cms.companyLegalName || siteName;
  const description = cms.defaultDescription || SEO_TEXT[locale].description;
  const image = cms.defaultOgImage
    ? new URL(cms.defaultOgImage, `${SITE_URL}/`).toString()
    : undefined;
  const address = cms.legalAddress || cms.address;

  const publisher: Record<string, unknown> = {
    "@type": "Organization",
    name: organizationName,
    url: SITE_URL,
  };
  if (cms.contactEmail) publisher.email = cms.contactEmail;
  if (cms.phone) publisher.telephone = cms.phone;
  if (cms.unp) publisher.identifier = cms.unp;
  if (address) {
    publisher.address = {
      "@type": "PostalAddress",
      streetAddress: address,
      addressCountry: "BY",
    };
  }

  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: siteName,
    url: SITE_URL,
    applicationCategory: "TravelApplication",
    operatingSystem: "Web",
    description,
    inLanguage: BROWSER_LANGUAGE_TAG(locale),
    ...(image ? { image } : {}),
    publisher,
  };
}

function BROWSER_LANGUAGE_TAG(locale: AppLocale): string {
  return { ru: "ru-BY", be: "be-BY", en: "en-US", zh: "zh-CN" }[locale];
}
