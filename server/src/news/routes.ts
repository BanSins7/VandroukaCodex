import { Router } from "express";
import { query, queryOne } from "../db.js";
import { seedNewsArticles } from "./seed.js";

export const newsRouter = Router();

type NewsRow = {
  id: string;
  tag: string;
  title: string;
  summary: string;
  body_json: string[];
  image: string;
  published_at: string;
};

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(1, Math.floor(diffMs / 60_000));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function articleToApi(row: NewsRow) {
  const body = Array.isArray(row.body_json) ? row.body_json : [];
  return {
    id: row.id,
    tag: row.tag,
    title: row.title,
    desc: row.summary,
    time: formatRelativeTime(row.published_at),
    image: row.image,
    body,
    publishedAt: row.published_at,
  };
}

async function publishedNews(): Promise<NewsRow[]> {
  return query<NewsRow>(
    `SELECT id, tag, title, summary, body_json, image, published_at
     FROM news_articles
     WHERE is_published = true
     ORDER BY position DESC, published_at DESC`
  );
}

async function publishedArticle(articleId: string): Promise<NewsRow | null> {
  return (await queryOne<NewsRow>(
    `SELECT id, tag, title, summary, body_json, image, published_at
     FROM news_articles
     WHERE id = $1 AND is_published = true`,
    [articleId]
  )) ?? null;
}

newsRouter.get("/", async (_req, res) => {
  let rows = await publishedNews();

  // Production should never show an empty news screen while the bundled
  // landing-blog feed exists. Re-seed once on demand if the DB is empty.
  if (rows.length === 0) {
    await seedNewsArticles();
    rows = await publishedNews();
  }

  // Do not let an old empty response survive a deploy in browser/CDN caches.
  res.set("Cache-Control", "no-store, max-age=0");
  res.json(rows.map(articleToApi));
});

newsRouter.get("/:articleId", async (req, res) => {
  let row = await publishedArticle(req.params.articleId);

  if (!row) {
    await seedNewsArticles();
    row = await publishedArticle(req.params.articleId);
  }

  if (!row) return res.status(404).json({ error: "Article not found" });

  res.set("Cache-Control", "no-store, max-age=0");
  res.json(articleToApi(row));
});
