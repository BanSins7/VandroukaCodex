import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";

import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(5000),
  category: z.enum(["culture", "food", "nature", "entertainment"]),
  city: z.string().trim().max(160).nullable().optional(),
  region: z.string().trim().max(160).nullable().optional(),
  rating: z.number().min(0).max(10).default(0),
  price: z.string().trim().max(120).default(""),
  entryFee: z.number().min(0).max(1_000_000).nullable().optional(),
  duration: z.string().trim().max(120).default(""),
  image: z.string().trim().max(1000).default(""),
  lat: z.number().min(51.2, "Широта должна быть в границах Беларуси").max(56.3, "Широта должна быть в границах Беларуси"),
  lng: z.number().min(23.1, "Долгота должна быть в границах Беларуси").max(32.8, "Долгота должна быть в границах Беларуси"),
});

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const body = schema.parse(await req.json());
    const id = `manual-${randomUUID()}`;
    const keyBase = `catalog.manual.${id}`;
    const row = await withTransaction(async (client) => {
      const result = await client.query(
        `INSERT INTO public.location_catalog (
           id, name_key, name, name_ru, description_key, description, description_ru,
           category, rating, price, duration, image, lat, lng, is_active,
           content_status, source_reference, locale_fallbacks,
           rag_status, moderated_by, moderated_at
         ) VALUES (
           $1, $2, $3, $3, $4, $5, $5,
           $6, $7, $8, $9, $10, $11, $12, false,
           'draft', 'admin-manual', ARRAY['en','be','zh']::text[],
           'pending', $13, now()
         )
         RETURNING *`,
        [
          id,
          `${keyBase}.name`,
          body.name,
          `${keyBase}.description`,
          body.description,
          body.category,
          body.rating,
          body.price,
          body.duration,
          body.image,
          body.lat,
          body.lng,
          admin.email,
        ],
      );
      let created = result.rows[0];
      if (body.city !== undefined || body.region !== undefined || body.entryFee !== undefined) {
        const updated = await client.query(
          `UPDATE public.location_catalog
           SET city=$1, region=$2, entry_fee=$3
           WHERE id=$4
           RETURNING *`,
          [body.city ?? null, body.region ?? null, body.entryFee ?? null, id],
        );
        created = updated.rows[0];
      }
      await writeAdminAudit(client, admin, "catalog.create", "location_catalog", id, null, created);
      return created;
    });
    return Response.json({ ok: true, row, rag: "skipped" }, { status: 201 });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
