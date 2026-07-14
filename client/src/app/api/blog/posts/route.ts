import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";

import { getBackendApiUrl } from "@/lib/backendUrl";
import config from "@payload-config";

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

function toPost(row: Record<string, any>) {
  return {
    id: String(row.id),
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    content: row.content,
    category: row.category,
    tags: String(row.tags ?? "").split(",").map((tag) => tag.trim()).filter(Boolean),
    author: {
      name: row.submitted_by_name,
      avatar: "",
      role: row.author_role || "Путешественник Vandrouka",
    },
    publishedAt: row.published_at || row.created_at,
    readingTime: row.reading_time || 3,
    coverImage: row.cover_image,
    featured: Boolean(row.featured),
  };
}

export async function GET() {
  try {
    const payload = await getPayload({ config });
    const result = await payload.find({
      collection: "blog-posts",
      overrideAccess: true,
      where: { status: { equals: "approved" } },
      sort: "-published_at",
      limit: 100,
    });
    return NextResponse.json({ posts: result.docs.map((doc) => toPost(doc as Record<string, any>)) });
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

    if (title.length < 8 || excerpt.length < 24 || content.length < 160) {
      return NextResponse.json(
        { error: "Добавьте заголовок, короткое описание и текст статьи минимум на пару абзацев." },
        { status: 400 }
      );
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
        cover_image: coverImage || "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80",
        tags: normalizeTags(body.tags).join(", "),
        submitted_by_id: user.id,
        submitted_by_name: user.name || user.email,
        submitted_by_email: user.email,
        author_role: "Путешественник Vandrouka",
        reading_time: estimateReadingTime(content),
      },
    });

    return NextResponse.json(
      {
        id: created.id,
        status: "pending",
        message: "Статья отправлена на проверку. После модерации она появится в блоге.",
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
