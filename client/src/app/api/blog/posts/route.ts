import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

import { getBackendApiUrl } from "@/lib/backendUrl";
import { getOptionalEnv } from "@/lib/env";

const BACKEND_API_URL = getBackendApiUrl();
const DATABASE_URL = getOptionalEnv("DATABASE_URL");

const CATEGORIES = new Set(["routes", "tips", "culture", "nature", "food", "history"]);

const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL }) : null;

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

async function ensureBlogTable() {
  if (!pool) {
    throw new Error("DATABASE_URL is not configured");
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS blog_posts (
      id SERIAL PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      featured BOOLEAN NOT NULL DEFAULT FALSE,
      category TEXT NOT NULL DEFAULT 'tips',
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      excerpt TEXT NOT NULL,
      content TEXT NOT NULL,
      cover_image TEXT NOT NULL DEFAULT 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80',
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      submitted_by_id TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      submitted_by_email TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'Путешественник Vandrouka',
      reading_time INTEGER NOT NULL DEFAULT 3,
      published_at TIMESTAMPTZ,
      rejection_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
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
    tags: Array.isArray(row.tags) ? row.tags.filter(Boolean) : [],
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
    if (!pool) {
      return NextResponse.json({ posts: [] }, { status: 200 });
    }

    await ensureBlogTable();
    const result = await pool.query(
      `SELECT *
       FROM blog_posts
       WHERE status = 'approved'
       ORDER BY COALESCE(published_at, created_at) DESC
       LIMIT 100`
    );

    return NextResponse.json({ posts: result.rows.map(toPost) });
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

    if (!pool) {
      return NextResponse.json(
        { error: "База данных блога не настроена." },
        { status: 503 }
      );
    }

    await ensureBlogTable();
    const created = await pool.query(
      `INSERT INTO blog_posts (
        status, title, slug, excerpt, content, category, cover_image, tags,
        submitted_by_id, submitted_by_name, submitted_by_email, author_role, reading_time
      ) VALUES (
        'pending', $1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12
      )
      RETURNING id`,
      [
        title,
        makeSlug(title),
        excerpt,
        content,
        category,
        coverImage || "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=80",
        JSON.stringify(normalizeTags(body.tags)),
        user.id,
        user.name || user.email,
        user.email,
        "Путешественник Vandrouka",
        estimateReadingTime(content),
      ]
    );

    return NextResponse.json(
      {
        id: created.rows[0]?.id,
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
