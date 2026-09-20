import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({
  tag: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(3).max(240).optional(),
  summary: z.string().trim().min(3).max(1000).optional(),
  image: z.string().trim().max(1000).refine((value) => {
    if (value.startsWith("/")) return !value.startsWith("//");
    try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
  }, "Некорректный URL изображения").optional(),
  isPublished: z.boolean().optional(),
  position: z.number().int().min(0).max(10000).optional(),
}).refine((value) => Object.keys(value).length > 0, "Нет изменений");

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query("SELECT id, tag, title, summary, image, published_at, is_published, position FROM public.news_articles WHERE id=$1 FOR UPDATE", [id]);
      if (!before.rows[0]) throw new AdminHttpError(404, "Новость не найдена");
      const current = before.rows[0];
      const updated = await client.query(
        `UPDATE public.news_articles SET tag=$1, title=$2, summary=$3, image=$4, is_published=$5, position=$6,
           published_at=CASE WHEN $5 AND published_at IS NULL THEN now() ELSE published_at END
         WHERE id=$7 RETURNING id, tag, title, summary, image, published_at, is_published, position`,
        [body.tag ?? current.tag, body.title ?? current.title, body.summary ?? current.summary, body.image ?? current.image,
          body.isPublished ?? current.is_published, body.position ?? current.position, id],
      );
      await writeAdminAudit(client, admin, "news.update", "news_articles", id, current, updated.rows[0]);
      return updated.rows[0];
    });
    return Response.json({ ok: true, row });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
