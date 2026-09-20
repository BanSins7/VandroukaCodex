import { NextRequest } from "next/server";

import {
  AdminHttpError,
  adminErrorResponse,
  adminPool,
  requireAdmin,
  writeAdminAuditEvent,
} from "@/admin/server";
import { ROLE_SETS } from "@/admin/rolePolicy";
import { getBackendApiUrl } from "@/lib/backendUrl";

async function snapshotCatalogPhoto(id: string) {
  const result = await adminPool().query(
    `SELECT l.id, l.image, l.photo_source_url, l.photo_attribution, l.photo_license_code,
            l.photo_license_url, l.photo_verified_at, l.photo_approved,
            p.content_hash, p.width, p.height, p.byte_size, p.source_page_url,
            p.attribution AS stored_attribution, p.license_code AS stored_license_code,
            p.verified_at AS stored_verified_at, p.is_approved AS stored_is_approved
       FROM public.location_catalog l
       LEFT JOIN public.location_catalog_photos p ON p.catalog_id=l.id
      WHERE l.id=$1`,
    [id],
  );
  return result.rows[0] ?? null;
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const { id } = await context.params;
    const token = process.env.SERVICE_TOKEN?.trim();
    if (!token) throw new AdminHttpError(503, "SERVICE_TOKEN не настроен");

    const before = await snapshotCatalogPhoto(id);
    if (!before) throw new AdminHttpError(404, "Место не найдено");

    const response = await fetch(`${getBackendApiUrl()}/internal/catalog/${encodeURIComponent(id)}/photo-rollback`, {
      method: "POST",
      headers: { "x-service-token": token },
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    const payload = await response.json().catch(() => ({ error: "Backend returned an invalid response" }));
    if (!response.ok) throw new AdminHttpError(response.status, String(payload.error ?? "Откат фото не выполнен"));

    const after = await snapshotCatalogPhoto(id);
    let auditRecorded = true;
    try {
      await writeAdminAuditEvent(admin, "catalog.photo.rollback", "location_catalog", id, before, after);
    } catch (auditError) {
      auditRecorded = false;
      console.error("[admin-audit] photo rollback was applied but audit write failed", auditError);
    }

    return Response.json({ ...payload, auditRecorded });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
