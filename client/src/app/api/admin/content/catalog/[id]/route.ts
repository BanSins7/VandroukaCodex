import { NextRequest } from "next/server";
import { z } from "zod";

import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

const schema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  nameEn: z.string().trim().max(200).nullable().optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  category: z.enum(["culture", "food", "nature", "entertainment"]).optional(),
  city: z.string().trim().max(160).nullable().optional(),
  region: z.string().trim().max(160).nullable().optional(),
  rating: z.number().min(0).max(5).optional(),
  price: z.string().trim().max(120).optional(),
  entryFee: z.number().min(0).max(5000).nullable().optional(),
  duration: z.string().trim().max(120).optional(),
  image: z.string().trim().max(1000).refine((value) => {
    if (value.startsWith("/")) return !value.startsWith("//");
    try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
  }, "Некорректный URL изображения").optional(),
  lat: z.number().min(51.2, "Широта должна быть в границах Беларуси").max(56.3, "Широта должна быть в границах Беларуси").optional(),
  lng: z.number().min(23.1, "Долгота должна быть в границах Беларуси").max(32.8, "Долгота должна быть в границах Беларуси").optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "Нет изменений");

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query(`SELECT id, name, name_en, description, category, city, region, rating,
          price, entry_fee, duration, image, lat, lng, is_active FROM public.location_catalog WHERE id=$1 FOR UPDATE`, [id]);
      if (!before.rows[0]) throw new AdminHttpError(404, "Место не найдено");
      const current = before.rows[0];
      const updated = await client.query(
        `UPDATE public.location_catalog SET name=$1, name_en=$2, description=$3, category=$4, city=$5,
          region=$6, rating=$7, price=$8, entry_fee=$9, duration=$10, image=$11, lat=$12, lng=$13, is_active=$14
         WHERE id=$15 RETURNING id, name, name_en, description, category, city, region, rating,
          price, entry_fee, duration, image, lat, lng, is_active`,
        [body.name ?? current.name, body.nameEn === undefined ? current.name_en : body.nameEn,
          body.description ?? current.description, body.category ?? current.category,
          body.city === undefined ? current.city : body.city, body.region === undefined ? current.region : body.region,
          body.rating ?? Number(current.rating), body.price ?? current.price,
          body.entryFee === undefined ? current.entry_fee : body.entryFee, body.duration ?? current.duration,
          body.image ?? current.image, body.lat ?? Number(current.lat), body.lng ?? Number(current.lng),
          body.isActive ?? current.is_active, id],
      );
      await writeAdminAudit(client, admin, "catalog.update", "location_catalog", id, current, updated.rows[0]);
      return updated.rows[0];
    });

    let rag: "updated" | "pending" = "pending";
    try {
      const token = process.env.SERVICE_TOKEN?.trim();
      if (token) {
        const response = await fetch(`${getBackendApiUrl()}/rag/reindex`, {
          method: "POST", headers: { "x-service-token": token }, cache: "no-store", signal: AbortSignal.timeout(5000),
        });
        if (response.ok) rag = "updated";
      }
    } catch {
      rag = "pending";
    }
    return Response.json({ ok: true, row, rag });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
