import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { normalizeAppLocale, type AppLocale } from "@/i18n/locales";
import {
  DEFAULT_CMS_SITE_SETTINGS,
  type CmsLinkZone,
  type CmsMediaItem,
  type CmsSiteContentPayload,
  type CmsSiteLink,
  type CmsSiteSettings,
} from "@/lib/cmsSiteContent";
import { isPayloadDatabaseReachable } from "../payloadDatabase";
import { isCmsEditableSiteTextKey } from "@/payload/lib/siteTextPolicy";
import { normalizeSafeCmsActionHref, normalizeSafeCmsPublicAssetUrl } from "@/lib/cmsUrl";

type Row = Record<string, unknown>;

const LOCALE_VALUE_FIELD: Record<AppLocale, string> = {
  ru: "value_ru",
  be: "value_be",
  en: "value_en",
  zh: "value_zh",
};

const LOCALE_LABEL_FIELD: Record<AppLocale, string> = {
  ru: "label_ru",
  be: "label_be",
  en: "label_en",
  zh: "label_zh",
};

const LOCALE_ALT_FIELD: Record<AppLocale, string> = {
  ru: "alt_ru",
  be: "alt_be",
  en: "alt_en",
  zh: "alt_zh",
};

const LINK_ZONES = new Set<CmsLinkZone>([
  "primary",
  "landing-legal",
  "app-footer",
]);

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function nonEmptyText(value: unknown, fallback: string) {
  const result = stringValue(value).trim();
  return result || fallback;
}

function replaceLegacyDefault(value: unknown, legacyValues: string[], fallback: string) {
  const result = stringValue(value).trim();
  if (!result || legacyValues.includes(result.toLowerCase())) return fallback;
  return result;
}

function localized(row: Row, field: string, fallbackField: string, locale: AppLocale) {
  // Non-Russian translations must be explicitly approved in this language.
  return nonEmptyText(row[field], locale === "ru" ? stringValue(row[fallbackField]) : "");
}

function publicAssetUrl(value: unknown, fallback: string) {
  return normalizeSafeCmsPublicAssetUrl(value) ?? fallback;
}

function toSettings(doc: unknown, locale: AppLocale): CmsSiteSettings {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};
  return {
    siteName: nonEmptyText(row.site_name, DEFAULT_CMS_SITE_SETTINGS.siteName),
    logoUrl: publicAssetUrl(row.logo_url, DEFAULT_CMS_SITE_SETTINGS.logoUrl),
    contactEmail: replaceLegacyDefault(row.contact_email, ["hello@beltripplanner.com"], DEFAULT_CMS_SITE_SETTINGS.contactEmail),
    infoEmail: replaceLegacyDefault(row.info_email, ["info@beltripplanner.com"], DEFAULT_CMS_SITE_SETTINGS.infoEmail),
    supportEmail: nonEmptyText(row.support_email, DEFAULT_CMS_SITE_SETTINGS.supportEmail),
    privacyEmail: nonEmptyText(row.privacy_email, DEFAULT_CMS_SITE_SETTINGS.privacyEmail),
    legalEmail: replaceLegacyDefault(row.legal_email, ["legal@beltripplanner.com"], DEFAULT_CMS_SITE_SETTINGS.legalEmail),
    phone: nonEmptyText(row.phone, DEFAULT_CMS_SITE_SETTINGS.phone),
    address: stringValue(row.address).trim(),
    legalAddress: stringValue(row.legal_address).trim(),
    hours: stringValue(row.hours).trim(),
    companyLegalName: nonEmptyText(row.company_legal_name, DEFAULT_CMS_SITE_SETTINGS.companyLegalName),
    unp: nonEmptyText(row.unp, DEFAULT_CMS_SITE_SETTINGS.unp),
    registrationInfo: stringValue(row.registration_info).trim(),
    heroSummerVideo: publicAssetUrl(row.hero_summer_video, DEFAULT_CMS_SITE_SETTINGS.heroSummerVideo),
    heroWinterVideo: publicAssetUrl(row.hero_winter_video, DEFAULT_CMS_SITE_SETTINGS.heroWinterVideo),
    defaultOgImage: publicAssetUrl(row.default_og_image, DEFAULT_CMS_SITE_SETTINGS.defaultOgImage),
    seoTitle: localized(row, `seo_title_${locale}`, "seo_title_ru", locale),
    seoDescription: localized(row, `seo_description_${locale}`, "seo_description_ru", locale),
    footerCopyright: replaceLegacyDefault(row.footer_copyright, ["beltrip · tic belarus"], DEFAULT_CMS_SITE_SETTINGS.footerCopyright),
    developerName: stringValue(row.developer_name).trim(),
    developerUrl: publicAssetUrl(row.developer_url, ""),
  };
}

function toLink(doc: unknown, locale: AppLocale): CmsSiteLink | null {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};
  const href = normalizeSafeCmsActionHref(row.href) ?? "";
  const zone = stringValue(row.zone) as CmsLinkZone;
  const label = localized(row, LOCALE_LABEL_FIELD[locale], "label_ru", locale).trim();
  if (!href || !label || !LINK_ZONES.has(zone)) return null;

  return {
    id: String(row.id ?? `${zone}:${href}`),
    zone,
    label,
    href,
    external: Boolean(row.external),
    position: Number(row.position ?? 0),
  };
}

function toMedia(doc: unknown, locale: AppLocale): CmsMediaItem | null {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};
  const slotKey = stringValue(row.slot_key).trim();
  const url = publicAssetUrl(row.url, "");
  const kind = stringValue(row.kind) === "video" ? "video" : "image";
  const rightsStatus = stringValue(row.rights_status);
  const verifiedAt = stringValue(row.verified_at).trim();
  const sourceUrl = stringValue(row.source_url).trim();
  const license = stringValue(row.license).trim();
  const attribution = stringValue(row.attribution).trim();
  const author = stringValue(row.author).trim();

  if (!slotKey || !url || rightsStatus === "review") return null;
  if (rightsStatus === "permission" && (!verifiedAt || !sourceUrl)) return null;
  if (rightsStatus === "licensed" && (!verifiedAt || !sourceUrl || !license || !attribution)) return null;

  return {
    id: String(row.id ?? slotKey),
    slotKey,
    kind,
    url,
    alt: localized(row, LOCALE_ALT_FIELD[locale], "alt_ru", locale).trim(),
    ...(author ? { author } : {}),
    ...(license ? { license } : {}),
    ...(attribution ? { attribution } : {}),
  };
}

function fallbackPayload(locale: AppLocale): CmsSiteContentPayload {
  return {
    locale,
    translations: {},
    settings: DEFAULT_CMS_SITE_SETTINGS,
    links: [],
    media: {},
  };
}

export async function GET(request: NextRequest) {
  const locale = normalizeAppLocale(request.nextUrl.searchParams.get("locale"));

  try {
    if (!(await isPayloadDatabaseReachable())) {
      return NextResponse.json(fallbackPayload(locale), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const payload = await getPayload({ config });
    const [textsResult, linksResult, settingsResult, mediaResult] = await Promise.all([
      payload.find({
        collection: "site-texts",
        overrideAccess: true,
        where: { status: { equals: "published" } },
        limit: 5000,
        pagination: false,
      }),
      payload.find({
        collection: "site-links",
        overrideAccess: true,
        where: { status: { equals: "published" } },
        sort: ["zone", "position"],
        limit: 200,
        pagination: false,
      }),
      payload.find({
        collection: "site-settings",
        overrideAccess: true,
        depth: 1,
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
        collection: "site-media",
        overrideAccess: true,
        where: {
          and: [
            { status: { equals: "published" } },
            { rights_status: { not_equals: "review" } },
          ],
        },
        sort: "-updatedAt",
        limit: 500,
        pagination: false,
      }),
    ]);

    const valueField = LOCALE_VALUE_FIELD[locale];
    const translations: Record<string, string> = {};
    for (const doc of textsResult.docs) {
      const row = doc as unknown as Row;
      const key = stringValue(row.key).trim();
      if (!key || !isCmsEditableSiteTextKey(key)) continue;
      const value = localized(row, valueField, "value_ru", locale);
      if (value.trim().length > 0) translations[key] = value;
    }

    const links = linksResult.docs
      .map((doc) => toLink(doc, locale))
      .filter((link): link is CmsSiteLink => Boolean(link));

    const media: Record<string, CmsMediaItem> = {};
    for (const doc of mediaResult.docs) {
      const item = toMedia(doc, locale);
      if (item && !media[item.slotKey]) media[item.slotKey] = item;
    }

    const response: CmsSiteContentPayload = {
      locale,
      translations,
      settings: toSettings(settingsResult.docs[0], locale),
      links,
      media,
    };

    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[api/cms/site-content]", error);
    return NextResponse.json(fallbackPayload(locale), {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
