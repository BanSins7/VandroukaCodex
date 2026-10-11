import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";

import { getBackendApiUrl } from "@/lib/backendUrl";
import config from "@payload-config";
import { isPayloadDatabaseReachable } from "../../cms/payloadDatabase";
import { normalizeSafeCmsPublicAssetUrl } from "@/lib/cmsUrl";
import { normalizeAppLocale, isSupportedLocale, type AppLocale } from "@/i18n/locales";
import { publishedBlogText } from "@/lib/blogCmsLocalization";

const BACKEND_API_URL = getBackendApiUrl();
const CATEGORIES = new Set(["routes", "tips", "culture", "nature", "food", "history"]);

type BackendUser = {
  id: string;
  email: string;
  name: string;
  isGuest?: boolean;
};

function sanitizeText(value: unknown, max = 8000) {
  return String(value ?? "").trim().slice(0, max);
}

function normalizeTags(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((tag) => sanitizeText(tag, 32))
    .filter(Boolean)
    .slice(0, 8)
    .map((tag) => tag);
}

async function getRegisteredUser(req: NextRequest): Promise<BackendUser | null> {
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;

  const res = await fetch(`${BACKEND_API_URL}/auth/me`, {
    headers: { authorization },
    cache: "no-store",
  });

  if (!res.ok) return null;
  const user = (await res.json()) as BackendUser;
  if (!user?.id || user.isGuest) return null;
  return user;
}

function makeSlug(title: string) {
  const base = title
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${base || "post"}-${Date.now().toString(36)}`;
}

function estimateReadingTime(content: string) {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2, Math.ceil(words / 180));
}

type Row = Record<string, unknown>;

function getText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function toPost(doc: unknown, locale: AppLocale) {
  const row = doc && typeof doc === "object" ? (doc as Row) : {};

  const source = {
    title: getText(row.title),
    excerpt: getText(row.excerpt),
    content: getText(row.content),
    tags: getText(row.tags),
    author_role: getText(row.author_role),
  };
  const sourceLocale = isSupportedLocale(getText(row.source_locale))
    ? getText(row.source_locale) as AppLocale : "ru";
  const localized = publishedBlogText(source, sourceLocale, locale, row.translations);
  if (!localized) return null;

  return {
    id: String(row.id || ""),
    slug: getText(row.slug),
    title: localized.title,
    excerpt: localized.excerpt,
    content: localized.content,
    category: getText(row.category),
    tags: localized.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
    author: {
      name: getText(row.submitted_by_name),
      avatar: "",
      role: localized.author_role || "BELTRIP",
    },
    publishedAt: getText(row.published_at) || getText(row.created_at),
    readingTime: Number(row.reading_time || 3),
    coverImage: normalizeSafeCmsPublicAssetUrl(row.cover_image) ?? "",
    featured: Boolean(row.featured),
  };
}

export async function GET(req: NextRequest) {
  const locale = normalizeAppLocale(req.nextUrl.searchParams.get("locale"));
  try {
    if (!(await isPayloadDatabaseReachable())) return NextResponse.json({ posts: [] });

    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "blog-posts",
      overrideAccess: true,
      where: { status: { equals: "approved" } },
      sort: "-published_at",
      limit: 100,
    });
    return NextResponse.json({ posts: result.docs.map((row) => toPost(row, locale)).filter(Boolean) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[blog/posts] GET", error);
    return NextResponse.json({ posts: [] }, { status: 200 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getRegisteredUser(req);
    if (!user) {
      return NextResponse.json(
        { error: "Публиковать статьи могут только зарегистрированные пользователи." },
        { status: 401 }
      );
    }

    const body = await req.json();
    const title = sanitizeText(body.title, 120);
    const excerpt = sanitizeText(body.excerpt, 240);
    const content = sanitizeText(body.content, 12000);
    const category = CATEGORIES.has(body.category) ? body.category : "tips";
    const coverImage = sanitizeText(body.coverImage, 600);
    const safeCoverImage = coverImage ? normalizeSafeCmsPublicAssetUrl(coverImage) : null;

    if (coverImage && !safeCoverImage) {
      return NextResponse.json({ error: "Обложка должна быть внутренним путём или HTTPS-ссылкой." }, { status: 400 });
    }

    if (title.length < 8 || excerpt.length < 24 || content.length < 160) {
      return NextResponse.json(
        { error: "Добавьте заголовок, короткое описание и текст статьи минимум на пару абзацев." },
        { status: 400 }
      );
    }

    if (!(await isPayloadDatabaseReachable())) {
      return NextResponse.json({ error: "Сервис публикаций временно недоступен." }, { status: 503 });
    }

    const payload = await getPayload({ config });
    const created = await payload.create({
      collection: "blog-posts",
      overrideAccess: true,
      data: {
        status: "pending",
        title,
        slug: makeSlug(title),
        excerpt,
        content,
        category,
        source_locale: normalizeAppLocale(body.locale),
        cover_image: safeCoverImage || "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80",
        tags: normalizeTags(body.tags).join(", "),
        submitted_by_id: user.id,
        submitted_by_name: user.name || user.email,
        submitted_by_email: user.email,
        author_role: "Путешественник BELTRIP",
        reading_time: estimateReadingTime(content),
      },
    });

    return NextResponse.json(
      {
        id: created.id,
        status: "pending",
        message: "submitted",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[blog/posts] POST", error);
    return NextResponse.json(
      { error: "Не удалось отправить статью на проверку." },
      { status: 500 }
    );
  }
}
