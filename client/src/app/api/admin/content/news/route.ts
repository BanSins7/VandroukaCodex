import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const imageSchema = z.string().trim().min(1).max(1000).refine((value) => {
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, "Некорректный URL изображения");

const schema = z.object({
  tag: z.string().trim().min(1).max(80),
  title: z.string().trim().min(3).max(240),
  summary: z.string().trim().min(3).max(1000),
  image: imageSchema,
  isPublished: z.boolean().default(true),
  position: z.number().int().min(0).max(10000).default(0),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const body = schema.parse(await req.json());
    const id = randomUUID();
    const row = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO public.news_articles
           (id, tag, title, summary, body_json, image, published_at, is_published, position)
         VALUES ($1, $2, $3, $4, '[]'::jsonb, $5, now(), $6, $7)
         RETURNING id, tag, title, summary, image, published_at, is_published, position`,
        [id, body.tag, body.title, body.summary, body.image, body.isPublished, body.position],
      );
      await writeAdminAudit(client, admin, "news.create", "news_articles", id, null, inserted.rows[0]);
      return inserted.rows[0];
    });
    return Response.json({ ok: true, row }, { status: 201 });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
