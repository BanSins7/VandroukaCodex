import { existsSync } from "node:fs";
import path from "node:path";
import { getPayload } from "payload";
import { Pool } from "pg";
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

type LegacyPost = {
  status: "pending" | "approved" | "rejected";
  featured: boolean;
  category: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  cover_image: string;
  tags: unknown;
  submitted_by_id: string;
  submitted_by_name: string;
  submitted_by_email: string;
  author_role: string;
  reading_time: number;
  published_at: Date | null;
  rejection_reason: string | null;
};

function tagText(value: unknown): string {
  return Array.isArray(value) ? value.map(String).filter(Boolean).join(", ") : String(value ?? "");
}

async function syncLegacyBlog(payload: Awaited<ReturnType<typeof getPayload>>) {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return { source: 0, created: 0, skipped: 0, available: false };

  const pool = new Pool({ connectionString });
  try {
    const exists = await pool.query<{ name: string | null }>("SELECT to_regclass('public.blog_posts')::text AS name");
    if (!exists.rows[0]?.name) return { source: 0, created: 0, skipped: 0, available: false };

    const legacy = await pool.query<LegacyPost>(
      `SELECT status, featured, category, title, slug, excerpt, content, cover_image, tags,
              submitted_by_id, submitted_by_name, submitted_by_email, author_role,
              reading_time, published_at, rejection_reason
       FROM public.blog_posts
       ORDER BY id`,
    );

    let created = 0;
    let skipped = 0;
    for (const post of legacy.rows) {
      const existing = await payload.find({
        collection: "blog-posts",
        overrideAccess: true,
        where: { slug: { equals: post.slug } },
        limit: 1,
      });
      if (existing.totalDocs > 0) {
        skipped += 1;
        continue;
      }

      const allowedCategory = ["routes", "tips", "culture", "nature", "food", "history"].includes(post.category)
        ? post.category
        : "tips";
      await payload.create({
        collection: "blog-posts",
        overrideAccess: true,
        data: {
          status: ["pending", "approved", "rejected"].includes(post.status) ? post.status : "pending",
          source_locale: "ru",
          featured: Boolean(post.featured),
          category: allowedCategory as "routes" | "tips" | "culture" | "nature" | "food" | "history",
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt,
          content: post.content,
          cover_image: post.cover_image,
          tags: tagText(post.tags),
          submitted_by_id: post.submitted_by_id || "legacy",
          submitted_by_name: post.submitted_by_name || "Редакция BELTRIP",
          submitted_by_email: post.submitted_by_email || "cms@vandrouka.local",
          author_role: post.author_role || "Путешественник BELTRIP",
          reading_time: Number(post.reading_time || 3),
          published_at: post.published_at?.toISOString() ?? null,
          rejection_reason: post.rejection_reason ?? undefined,
        },
      });
      created += 1;
    }
    return { source: legacy.rowCount ?? legacy.rows.length, created, skipped, available: true };
  } finally {
    await pool.end();
  }
}

const defaultLinks = [
  ["primary", "/about", "publicLayout.about"],
  ["primary", "/planner", "publicLayout.planner"],
  ["primary", "/catalog", "publicLayout.catalog"],
  ["primary", "/events", "publicLayout.events"],
  ["primary", "/tariffs", "publicLayout.tariffs"],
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
  let settingsDoc = settings.docs[0] as any;
  if (!settingsDoc) {
    settingsDoc = await payload.create({
      collection: "site-settings",
      overrideAccess: true,
      data: {
        singleton_key: "main",
        status: "published",
        site_name: "BELTRIP",
        logo_url: "/beltrip-logo.png",
        contact_email: "beltripplanner@gmail.com",
        info_email: "beltripplanner@gmail.com",
        support_email: "beltripplanner@gmail.com",
        privacy_email: "privacy@beltripplanner.com",
        legal_email: "beltripplanner@gmail.com",
        phone: "+375 29 1273222",
        company_legal_name: "Самозанятый Гюрханель Ю.А.",
        unp: "KB1657786",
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
        footer_copyright: "BELTRIP · Самозанятый Гюрханель Ю.А.",
        developer_name: "dioxoid.com",
        developer_url: "https://dioxoid.com",
      },
    });
  } else {
    const patch: any = {};
    const legacy = (value: unknown, expected: string) => String(value ?? "").trim().toLowerCase() === expected.toLowerCase();
    if (!String(settingsDoc.company_legal_name ?? "").trim()) patch.company_legal_name = "Самозанятый Гюрханель Ю.А.";
    if (!String(settingsDoc.unp ?? "").trim()) patch.unp = "KB1657786";
    if (!String(settingsDoc.phone ?? "").trim()) patch.phone = "+375 29 1273222";
    if (!String(settingsDoc.contact_email ?? "").trim() || legacy(settingsDoc.contact_email, "hello@beltripplanner.com")) patch.contact_email = "beltripplanner@gmail.com";
    if (!String(settingsDoc.info_email ?? "").trim() || legacy(settingsDoc.info_email, "info@beltripplanner.com")) patch.info_email = "beltripplanner@gmail.com";
    if (!String(settingsDoc.legal_email ?? "").trim() || legacy(settingsDoc.legal_email, "legal@beltripplanner.com")) patch.legal_email = "beltripplanner@gmail.com";
    if (!String(settingsDoc.footer_copyright ?? "").trim() || legacy(settingsDoc.footer_copyright, "BELTRIP · TIC Belarus")) patch.footer_copyright = "BELTRIP · Самозанятый Гюрханель Ю.А.";
    if (Object.keys(patch).length) {
      settingsDoc = await payload.update({
        collection: "site-settings",
        id: settingsDoc.id,
        overrideAccess: true,
        data: patch,
      });
    }
  }

  const mediaSeeds = [
    { slot_key: "site.logo", title: "Логотип BELTRIP", kind: "image", url: String(settingsDoc.logo_url || "/beltrip-logo.png"), alt_ru: "BELTRIP" },
    { slot_key: "auth.hero.background", title: "Фон экрана авторизации", kind: "image", url: "/images/belarus-lakes-hero.png", alt_ru: "Озёра Беларуси" },
    { slot_key: "payment.webpay-logo", title: "Логотип WEBPAY в подвале", kind: "image", url: "/payments/webpay.webp", alt_ru: "WEBPAY" },
    { slot_key: "payment.schemes", title: "Платёжные системы в подвале", kind: "image", url: "/payments/payment-schemes-approved.webp", alt_ru: "Visa, Visa Secure, Mastercard SecureCode, Белкарт и Белкарт Интернет Пароль" },
  ] as const;
  const existingMedia = await payload.find({ collection: "site-media", overrideAccess: true, limit: 500, pagination: false });
  const mediaSlots = new Set(existingMedia.docs.map((doc) => String((doc as any).slot_key || "")));
  let updatedMedia = 0;
  for (const doc of existingMedia.docs) {
    const row = doc as any;
    if (String(row.slot_key || "") !== "payment.schemes") continue;
    const currentUrl = String(row.url || "");
    if (currentUrl !== "/payments/payment-schemes-no-erip.webp") continue;
    await payload.update({
      collection: "site-media",
      id: row.id,
      overrideAccess: true,
      data: {
        url: "/payments/payment-schemes-approved.webp",
        alt_ru: "Visa, Visa Secure, Mastercard SecureCode, Белкарт и Белкарт Интернет Пароль",
      },
    });
    updatedMedia += 1;
  }
  let createdMedia = 0;
  for (const item of mediaSeeds) {
    if (!item.url || mediaSlots.has(item.slot_key)) continue;
    await payload.create({
      collection: "site-media",
      overrideAccess: true,
      data: {
        status: "draft",
        rights_status: "review",
        title: item.title,
        slot_key: item.slot_key,
        kind: item.kind,
        url: item.url,
        alt_ru: item.alt_ru,
      },
    });
    createdMedia += 1;
  }

  const pageSeeds = [
    ["about", "О проекте"], ["tariffs", "Тарифы"], ["contacts", "Контакты"], ["privacy", "Политика конфиденциальности"],
    ["terms", "Условия использования"], ["payment-info", "Информация об оплате"], ["cooperation", "Сотрудничество"], ["faq", "Частые вопросы"],
  ] as const;
  const existingPages = await payload.find({ collection: "pages", overrideAccess: true, limit: 500, pagination: false });
  const pageKeys = new Set(existingPages.docs.map((doc) => `${String((doc as any).slug)}:${String((doc as any).locale || "ru")}`));
  let createdPages = 0;
  for (const [slug, title] of pageSeeds) {
    if (pageKeys.has(`${slug}:ru`)) continue;
    await payload.create({
      collection: "pages",
      overrideAccess: true,
      data: { page_key: `${slug}:ru`, slug, locale: "ru", status: "draft", title },
    });
    createdPages += 1;
  }

  const legacyBlog = await syncLegacyBlog(payload);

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
    `[cms] done: texts created=${createdTexts}, texts updated=${updatedTexts}, links created=${createdLinks}, settings=${settings.docs.length ? "kept" : "created"}, media created=${createdMedia}, media updated=${updatedMedia}, page drafts created=${createdPages}`,
  );
  console.log(
    legacyBlog.available
      ? `[cms] legacy blog: source=${legacyBlog.source}, created=${legacyBlog.created}, skipped=${legacyBlog.skipped}`
      : "[cms] legacy blog: public.blog_posts not found; empty blog is valid until authors create articles",
  );
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[cms] sync failed", error);
    process.exit(1);
  });
