import { createHash } from "node:crypto";

import { NextRequest } from "next/server";
import sharp from "sharp";

import {
  AdminHttpError,
  adminErrorResponse,
  requireAdmin,
  withTransaction,
  writeAdminAudit,
} from "@/admin/server";
import { ROLE_SETS } from "@/admin/rolePolicy";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_WIDTH = 1800;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function adminUploadSourcePage(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
        return url.origin;
      }
    } catch {
      // Fall through to the canonical public site below.
    }
  }
  return "https://beltripplanner.com/";
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const { id } = await context.params;
    if (!id?.trim()) throw new AdminHttpError(400, "Не указана карточка места");

    const form = await req.formData();
    const raw = form.get("photo");
    if (!(raw instanceof File)) throw new AdminHttpError(400, "Выберите файл фотографии");
    if (!ALLOWED_TYPES.has(raw.type)) throw new AdminHttpError(400, "Поддерживаются JPG, PNG и WebP");
    if (raw.size <= 0) throw new AdminHttpError(400, "Файл фотографии пустой");
    if (raw.size > MAX_UPLOAD_BYTES) throw new AdminHttpError(400, "Фотография должна быть не больше 15 МБ");

    let normalized: { data: Buffer; width: number; height: number };
    try {
      const input = Buffer.from(await raw.arrayBuffer());
      const result = await sharp(input, { failOn: "error", limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });
      if (!result.info.width || !result.info.height) throw new Error("invalid image dimensions");
      normalized = { data: result.data, width: result.info.width, height: result.info.height };
    } catch {
      throw new AdminHttpError(400, "Не удалось прочитать изображение. Выберите другой JPG, PNG или WebP");
    }

    const contentHash = createHash("sha256").update(normalized.data).digest("hex");
    const sourcePageUrl = adminUploadSourcePage();
    const attribution = "BELTRIP";
    const licenseCode = "proprietary-approved";

    await withTransaction(async (client) => {
      const before = await client.query("SELECT * FROM public.location_catalog WHERE id=$1 FOR UPDATE", [id]);
      if (!before.rows[0]) throw new AdminHttpError(404, "Место не найдено");

      await client.query(
        `INSERT INTO public.location_catalog_photos (
           catalog_id, webp, width, height, byte_size, content_hash, source_url,
           attribution, license_code, license_url, source_page_url, verified_at, is_approved, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,$10,now(),true,now())
         ON CONFLICT (catalog_id) DO UPDATE SET
           webp=EXCLUDED.webp,
           width=EXCLUDED.width,
           height=EXCLUDED.height,
           byte_size=EXCLUDED.byte_size,
           content_hash=EXCLUDED.content_hash,
           source_url=EXCLUDED.source_url,
           attribution=EXCLUDED.attribution,
           license_code=EXCLUDED.license_code,
           license_url=EXCLUDED.license_url,
           source_page_url=EXCLUDED.source_page_url,
           verified_at=EXCLUDED.verified_at,
           is_approved=true,
           updated_at=now()`,
        [
          id,
          normalized.data,
          normalized.width,
          normalized.height,
          normalized.data.length,
          contentHash,
          sourcePageUrl,
          attribution,
          licenseCode,
          sourcePageUrl,
        ],
      );

      const updated = await client.query(
        `UPDATE public.location_catalog SET
           image=$1,
           photo_source_url=$2,
           photo_attribution=$3,
           photo_license_code=$4,
           photo_license_url=NULL,
           photo_verified_at=now(),
           photo_approved=true,
           moderated_by=$5,
           moderated_at=now()
         WHERE id=$6
         RETURNING *`,
        [`/api/locations/catalog/${encodeURIComponent(id)}/photo.webp`, sourcePageUrl, attribution, licenseCode, admin.email, id],
      );

      await writeAdminAudit(
        client,
        admin,
        "catalog.photo.upload",
        "location_catalog",
        id,
        before.rows[0],
        updated.rows[0] ?? null,
      );
    });

    return Response.json({
      ok: true,
      photo: {
        width: normalized.width,
        height: normalized.height,
        byteSize: normalized.data.length,
      },
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
