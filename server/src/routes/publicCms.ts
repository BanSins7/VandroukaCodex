import { Router } from "express";
import { query } from "../db.js";
import { cached, cacheTtlMs } from "../lib/asyncTtlCache.js";

const LOCALES = ["ru", "be", "en", "zh"] as const;
type Locale = (typeof LOCALES)[number];

type SiteLinkZone =
  | "primary"
  | "footer-product"
  | "footer-company"
  | "landing-legal"
  | "app-footer";

const LINK_ZONES = new Set<SiteLinkZone>([
  "primary",
  "footer-product",
  "footer-company",
  "landing-legal",
  "app-footer",
]);

const LOCALE_ALT_FIELD: Record<Locale, string> = {
  ru: "alt_ru",
  be: "alt_be",
  en: "alt_en",
  zh: "alt_zh",
};

const DEFAULT_SETTINGS = {
  siteName: "BELTRIP",
  logoUrl: "/beltrip-logo.webp",
  contactEmail: "hello@beltripplanner.com",
  infoEmail: "info@beltripplanner.com",
  supportEmail: "support@beltripplanner.com",
  privacyEmail: "privacy@beltripplanner.com",
  legalEmail: "legal@beltripplanner.com",
  phone: "",
  address: "",
  legalAddress: "",
  hours: "",
  companyLegalName: "",
  unp: "",
  registrationInfo: "",
  heroSummerVideo: "/hero-summer.webm",
  heroWinterVideo: "/hero-winter.webm",
  defaultOgImage: "/opengraph-image",
  seoTitle: "",
  seoDescription: "",
  footerCopyright: "BELTRIP · TIC Belarus",
  developerName: "dioxoid.com",
  developerUrl: "https://dioxoid.com",
};

function localeFromQuery(value: unknown): Locale {
  const locale = String(value ?? "").split("-")[0].toLowerCase();
  return LOCALES.includes(locale as Locale) ? (locale as Locale) : "ru";
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isPublicSiteTextKey(key: string) {
  return !key.startsWith("adminDashboard.");
}

function isSafeRelativePath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//");
}

function publicAssetUrl(value: unknown, fallback: string) {
  const candidate = text(value);
  return isSafeRelativePath(candidate) || /^https?:\/\//i.test(candidate) ? candidate : fallback;
}

function publicHref(value: unknown) {
  const href = text(value);
  return isSafeRelativePath(href) || /^(https?:\/\/|mailto:|tel:)/i.test(href) ? href : "";
}

function fallbackSiteContent(locale: Locale) {
  return { locale, translations: {}, settings: DEFAULT_SETTINGS, links: [], media: {} };
}

export const publicCmsRouter = Router();

const CMS_PUBLIC_CACHE_TTL_MS = cacheTtlMs("CMS_PUBLIC_CACHE_TTL_MS", 10_000);

publicCmsRouter.get("/site-content", async (req, res) => {
  const locale = localeFromQuery(req.query.locale);
  const valueColumn = `value_${locale}`;
  const labelColumn = `label_${locale}`;

  try {
    const payload = await cached(`public-cms:site-content:${locale}`, CMS_PUBLIC_CACHE_TTL_MS, async () => {
      const [settingsRows, textRows, linkRows, mediaRows] = await Promise.all([
      query<Record<string, unknown>>(
        `SELECT *
           FROM cms.site_settings
          WHERE singleton_key = 'main' AND status = 'published'
          ORDER BY updated_at DESC
          LIMIT 1`,
      ),
      query<Record<string, unknown>>(
        `SELECT key, ${valueColumn} AS localized_value, value_ru
           FROM cms.site_texts
          WHERE status = 'published'`,
      ),
      query<Record<string, unknown>>(
        `SELECT id, zone, ${labelColumn} AS localized_label, label_ru, href, external, position
           FROM cms.site_links
          WHERE status = 'published'
          ORDER BY zone ASC, position ASC, id ASC`,
      ),
      query<Record<string, unknown>>(
        `SELECT id, slot_key, kind, url, alt_ru, alt_be, alt_en, alt_zh,
                rights_status, source_url, author, license, attribution, verified_at
           FROM cms.site_media
          WHERE status = 'published'
            AND rights_status <> 'review'
            AND slot_key IS NOT NULL
          ORDER BY updated_at DESC, id DESC`,
      ),
    ]);

    const row = settingsRows[0] ?? {};
    const translations: Record<string, string> = {};
    for (const item of textRows) {
      const key = text(item.key);
      const value = text(item.localized_value) || text(item.value_ru);
      if (key && value && isPublicSiteTextKey(key)) translations[key] = value;
    }

    const links = linkRows.flatMap((item) => {
      const zone = text(item.zone) as SiteLinkZone;
      const href = publicHref(item.href);
      const label = text(item.localized_label) || text(item.label_ru);
      if (!LINK_ZONES.has(zone) || !href || !label) return [];
      return [{
        id: String(item.id ?? `${zone}:${href}`),
        zone,
        label,
        href,
        external: Boolean(item.external),
        position: Number(item.position ?? 0),
      }];
    });

    const media: Record<string, Record<string, unknown>> = {};
    for (const item of mediaRows) {
      const slotKey = text(item.slot_key);
      const url = publicAssetUrl(item.url, "");
      const rightsStatus = text(item.rights_status);
      const verifiedAt = item.verified_at instanceof Date ? item.verified_at.toISOString() : text(item.verified_at);
      const sourceUrl = text(item.source_url);
      const license = text(item.license);
      const attribution = text(item.attribution);
      const author = text(item.author);
      if (!slotKey || !url || media[slotKey]) continue;
      if (rightsStatus === "permission" && (!verifiedAt || !sourceUrl)) continue;
      if (rightsStatus === "licensed" && (!verifiedAt || !sourceUrl || !license || !attribution)) continue;

      media[slotKey] = {
        id: String(item.id ?? slotKey),
        slotKey,
        kind: text(item.kind) === "video" ? "video" : "image",
        url,
        alt: text(item[LOCALE_ALT_FIELD[locale]]) || text(item.alt_ru),
        ...(author ? { author } : {}),
        ...(license ? { license } : {}),
        ...(attribution ? { attribution } : {}),
      };
    }

    const settings = {
      siteName: text(row.site_name) || DEFAULT_SETTINGS.siteName,
      logoUrl: publicAssetUrl(row.logo_url, DEFAULT_SETTINGS.logoUrl),
      contactEmail: text(row.contact_email) || DEFAULT_SETTINGS.contactEmail,
      infoEmail: text(row.info_email) || DEFAULT_SETTINGS.infoEmail,
      supportEmail: text(row.support_email) || DEFAULT_SETTINGS.supportEmail,
      privacyEmail: text(row.privacy_email) || DEFAULT_SETTINGS.privacyEmail,
      legalEmail: text(row.legal_email) || DEFAULT_SETTINGS.legalEmail,
      phone: text(row.phone),
      address: text(row.address),
      legalAddress: text(row.legal_address),
      hours: text(row.hours),
      companyLegalName: text(row.company_legal_name),
      unp: text(row.unp),
      registrationInfo: text(row.registration_info),
      heroSummerVideo: publicAssetUrl(row.hero_summer_video, DEFAULT_SETTINGS.heroSummerVideo),
      heroWinterVideo: publicAssetUrl(row.hero_winter_video, DEFAULT_SETTINGS.heroWinterVideo),
      defaultOgImage: publicAssetUrl(row.default_og_image, DEFAULT_SETTINGS.defaultOgImage),
      seoTitle: text(row[`seo_title_${locale}`]) || text(row.seo_title_ru),
      seoDescription: text(row[`seo_description_${locale}`]) || text(row.seo_description_ru),
      footerCopyright: text(row.footer_copyright) || DEFAULT_SETTINGS.footerCopyright,
      developerName: text(row.developer_name),
      developerUrl: publicAssetUrl(row.developer_url, ""),
    };

      return { locale, translations, settings, links, media };
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  } catch (error) {
    // The landing must keep working before/while CMS migrations are applied.
    console.warn("[public-cms] site content fallback", error);
    res.setHeader("Cache-Control", "no-store");
    res.json(fallbackSiteContent(locale));
  }
});

publicCmsRouter.get("/events", async (_req, res) => {
  try {
    const payload = await cached("public-cms:events", CMS_PUBLIC_CACHE_TTL_MS, async () => {
      const rows = await query<Record<string, unknown>>(
      `SELECT id, slug, title, category, description, image, location, price,
              month_index, event_date, event_end_date, date_label, link, position,
              status, verification_status, organizer, phone, email, contact_info,
              source_year, source_date_raw, latitude, longitude
         FROM cms.events
        WHERE status IN ('published','archived')
        ORDER BY event_date ASC NULLS LAST, position ASC, id ASC`,
    );

    const events = rows.map((row) => {
      const eventDate = row.event_date instanceof Date
        ? row.event_date.toISOString()
        : text(row.event_date) || null;
      const eventEndDate = row.event_end_date instanceof Date
        ? row.event_end_date.toISOString()
        : text(row.event_end_date) || null;
      const calendarMonth = eventDate?.match(/^\d{4}-(\d{2})-/)?.[1];
      const parsedMonth = calendarMonth ? Number(calendarMonth) - 1 : Number.NaN;
      const monthIndex = Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11
        ? parsedMonth
        : Number(row.month_index ?? 0);
      const link = text(row.link);

      return {
        id: String(row.slug || row.id || ""),
        title: text(row.title),
        category: text(row.category),
        description: text(row.description),
        image: text(row.image),
        location: text(row.location),
        price: text(row.price),
        monthIndex,
        eventDate,
        eventEndDate,
        dateLabel: text(row.date_label),
        link: /^https?:\/\//i.test(link) ? link : "",
        status: text(row.status) === "archived" ? "archived" : "published",
        verificationStatus: ["verified", "historical"].includes(text(row.verification_status))
          ? text(row.verification_status)
          : "needs-review",
        organizer: text(row.organizer),
        phone: text(row.phone),
        email: text(row.email),
        contactInfo: text(row.contact_info),
        sourceYear: Number(row.source_year || 0) || null,
        sourceDateRaw: text(row.source_date_raw),
        latitude: Number.isFinite(Number(row.latitude)) ? Number(row.latitude) : null,
        longitude: Number.isFinite(Number(row.longitude)) ? Number(row.longitude) : null,
      };
    });

      return { events, available: true };
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(payload);
  } catch (error) {
    console.warn("[public-cms] events fallback", error);
    res.setHeader("Cache-Control", "no-store");
    res.json({ events: [], available: false });
  }
});
