import { existsSync } from "node:fs";
import path from "node:path";
import { getPayload } from "payload";
import ru from "../../i18n/locales/ru/translation.json";
import be from "../../i18n/locales/be/translation.json";
import en from "../../i18n/locales/en/translation.json";
import zh from "../../i18n/locales/zh/translation.json";
import { isCmsEditableSiteTextKey } from "../lib/siteTextPolicy";

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (existsSync(envLocalPath)) {
  process.loadEnvFile(envLocalPath);
}

const overwrite = process.argv.includes("--overwrite");

type LocaleValues = {
  value_ru: string;
  value_be: string;
  value_en: string;
  value_zh: string;
};

type TranslationTree = Record<string, unknown>;

function flatten(value: unknown, prefix = "", target: Record<string, string> = {}) {
  if (typeof value === "string") {
    if (prefix) target[prefix] = value;
    return target;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => flatten(item, prefix ? `${prefix}.${index}` : String(index), target));
    return target;
  }
  if (value && typeof value === "object") {
    Object.entries(value as Record<string, unknown>).forEach(([key, child]) => {
      flatten(child, prefix ? `${prefix}.${key}` : key, target);
    });
  }
  return target;
}

function valueAt(source: Record<string, string>, key: string) {
  return source[key] ?? "";
}

function areaForKey(key: string) {
  const root = key.split(".")[0];
  if (["header", "footer", "hero", "section2", "section3", "events", "journal", "article", "event", "flow"].includes(root)) return "landing";
  if (["publicLayout", "aboutPage", "contacts", "faqPage", "cooperation", "privacy", "terms", "paymentInfo", "pricing", "landing"].includes(root)) return "public";
  if (["auth", "registration"].includes(root)) return "auth";
  if (["subscription", "billing"].includes(root)) return "billing";
  if (["trip", "tripWorkspace", "route", "calendar", "budget", "group", "groups", "chat", "planner"].includes(root)) return "trips";
  if (["dashboard", "nav", "profile", "friends", "news", "settings", "saved"].includes(root)) return "dashboard";
  if (["notifications", "notification"].includes(root)) return "notifications";
  if (["common", "languageSwitcher", "errors"].includes(root)) return "global";
  return "other";
}

function getNestedString(tree: TranslationTree, key: string) {
  const value = key.split(".").reduce<unknown>((current, segment) => {
    if (current && typeof current === "object") return (current as Record<string, unknown>)[segment];
    return undefined;
  }, tree);
  return typeof value === "string" ? value : "";
}

const defaultLinks = [
  ["primary", "/about", "publicLayout.about"],
  ["primary", "/planner", "publicLayout.planner"],
  ["primary", "/catalog", "publicLayout.catalog"],
  ["primary", "/events", "publicLayout.events"],
  ["primary", "/tariffs", "publicLayout.tariffs"],
  ["footer-product", "/planner", "publicLayout.planner"],
  ["footer-product", "/tariffs", "publicLayout.tariffs"],
  ["footer-product", "/faq", "publicLayout.faq"],
  ["footer-product", "/catalog", "publicLayout.catalog"],
  ["footer-product", "/events", "publicLayout.events"],
  ["footer-product", "/blog", "publicLayout.blog"],
  ["footer-company", "/about", "publicLayout.about"],
  ["footer-company", "/contacts", "landing.footerContacts"],
  ["footer-company", "/cooperation", "cooperation.footerLink"],
  ["footer-company", "/privacy", "landing.footerPrivacy"],
  ["footer-company", "/terms", "landing.footerTerms"],
  ["footer-company", "/payment-info", "paymentInfo.footerLink"],
  ["landing-legal", "/privacy", "footer.privacy"],
  ["landing-legal", "/terms", "footer.terms"],
  ["landing-legal", "/cooperation", "footer.cooperation"],
  ["app-footer", "/about", "appShell.footerAbout"],
  ["app-footer", "/privacy", "appShell.footerPrivacy"],
  ["app-footer", "/terms", "appShell.footerTerms"],
  ["app-footer", "/payment-info", "paymentInfo.footerLink"],
  ["app-footer", "/contacts", "appShell.footerContacts"],
] as const;

async function run() {
  // This script runs outside a Next.js request context, so collection hooks
  // must not call revalidatePath while the bulk import is running.
  process.env.BELTRIP_CMS_SKIP_REVALIDATION = "1";

  const { default: config } = await import("../payload.config");
  const payload = await getPayload({ config });
  const flattened = {
    ru: flatten(ru),
    be: flatten(be),
    en: flatten(en),
    zh: flatten(zh),
  };
  const allKeys = Array.from(new Set(Object.values(flattened).flatMap((locale) => Object.keys(locale))))
    .filter(isCmsEditableSiteTextKey)
    .sort();

  const existingTexts = await payload.find({
    collection: "site-texts",
    overrideAccess: true,
    limit: 10_000,
    pagination: false,
  });
  const byKey = new Map(existingTexts.docs.map((doc) => [String((doc as any).key), doc]));

  let createdTexts = 0;
  let updatedTexts = 0;
  for (const key of allKeys) {
    const values: LocaleValues = {
      value_ru: valueAt(flattened.ru, key),
      value_be: valueAt(flattened.be, key),
      value_en: valueAt(flattened.en, key),
      value_zh: valueAt(flattened.zh, key),
    };
    const existing = byKey.get(key) as any;
    if (!existing) {
      await payload.create({
        collection: "site-texts",
        overrideAccess: true,
        data: {
          status: "published",
          key,
          area: areaForKey(key),
          description: "Синхронизировано из встроенных переводов BELTRIP.",
          ...values,
        },
      });
      createdTexts += 1;
    } else if (overwrite) {
      await payload.update({
        collection: "site-texts",
        id: existing.id,
        overrideAccess: true,
        data: { ...values, area: areaForKey(key) },
      });
      updatedTexts += 1;
    }
    if ((createdTexts + updatedTexts) % 250 === 0 && createdTexts + updatedTexts > 0) {
      console.log(`[cms] texts processed: ${createdTexts + updatedTexts}`);
    }
  }

  const settings = await payload.find({
    collection: "site-settings",
    overrideAccess: true,
    where: { singleton_key: { equals: "main" } },
    limit: 1,
  });
  if (!settings.docs.length) {
    await payload.create({
      collection: "site-settings",
      overrideAccess: true,
      data: {
        singleton_key: "main",
        status: "published",
        site_name: "BELTRIP",
        logo_url: "/beltrip-logo.webp",
        contact_email: "hello@beltripplanner.com",
        info_email: "info@beltripplanner.com",
        support_email: "support@beltripplanner.com",
        privacy_email: "privacy@beltripplanner.com",
        legal_email: "legal@beltripplanner.com",
        hero_summer_video: "/hero-summer.webm",
        hero_winter_video: "/hero-winter.webm",
        default_og_image: "/opengraph-image",
        seo_title_ru: "BELTRIP — планировщик путешествий по Беларуси",
        seo_description_ru: "Маршруты, места, события, бюджет, группы и AI-гид для путешествий по Беларуси.",
        seo_title_be: "BELTRIP — планавальнік падарожжаў па Беларусі",
        seo_description_be: "Маршруты, месцы, падзеі, бюджэт, групы і AI-гід для падарожжаў па Беларусі.",
        seo_title_en: "BELTRIP — Belarus Travel Planner",
        seo_description_en: "Routes, places, events, budgets, group planning and an AI guide for travel around Belarus.",
        seo_title_zh: "BELTRIP — 白俄罗斯旅行规划器",
        seo_description_zh: "为白俄罗斯旅行提供路线、地点、活动、预算、团队规划和 AI 导游。",
        footer_copyright: "BELTRIP · TIC Belarus",
        developer_name: "dioxoid.com",
        developer_url: "https://dioxoid.com",
      },
    });
  }

  const existingLinks = await payload.find({
    collection: "site-links",
    overrideAccess: true,
    limit: 500,
    pagination: false,
  });
  const linkKeys = new Set(existingLinks.docs.map((doc) => `${(doc as any).zone}:${(doc as any).href}`));
  let createdLinks = 0;
  for (const [zone, href, labelKey] of defaultLinks) {
    if (linkKeys.has(`${zone}:${href}`)) continue;
    const position = defaultLinks.filter(([candidateZone]) => candidateZone === zone).findIndex(([, candidateHref]) => candidateHref === href);
    await payload.create({
      collection: "site-links",
      overrideAccess: true,
      data: {
        status: "published",
        zone,
        href,
        external: false,
        position,
        label_ru: getNestedString(ru as TranslationTree, labelKey) || href,
        label_be: getNestedString(be as TranslationTree, labelKey),
        label_en: getNestedString(en as TranslationTree, labelKey),
        label_zh: getNestedString(zh as TranslationTree, labelKey),
      },
    });
    createdLinks += 1;
  }

  console.log(
    `[cms] done: texts created=${createdTexts}, texts updated=${updatedTexts}, links created=${createdLinks}, settings=${settings.docs.length ? "kept" : "created"}`,
  );
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[cms] sync failed", error);
    process.exit(1);
  });
