import { NextRequest } from "next/server";
import { z } from "zod";

import {
  AdminHttpError,
  adminErrorResponse,
  adminPool,
  requireAdmin,
  writeAdminAuditEvent,
} from "@/admin/server";
import { ROLE_SETS } from "@/admin/rolePolicy";
import { getBackendApiUrl } from "@/lib/backendUrl";

const schema = z.object({ action: z.enum(["approve", "reject", "reset"]), confirmRights: z.boolean().optional() });

async function snapshotCandidate(catalogId: string, candidateId: string) {
  const result = await adminPool().query(
    `SELECT pc.id, pc.catalog_id, pc.provider, pc.status, pc.image_url, pc.source_page_url,
            pc.license_code, pc.attribution, pc.rights_verified, pc.verified_at,
            l.image AS catalog_image, l.photo_source_url, l.photo_attribution,
            l.photo_license_code, l.photo_verified_at, l.photo_approved
       FROM public.location_catalog_photo_candidates pc
       JOIN public.location_catalog l ON l.id=pc.catalog_id
      WHERE pc.catalog_id=$1 AND pc.id=$2`,
    [catalogId, Number(candidateId)],
  );
  return result.rows[0] ?? null;
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string; candidateId: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const body = schema.parse(await req.json());
    const { id, candidateId } = await context.params;
    if (!/^\d+$/.test(candidateId)) throw new AdminHttpError(400, "Некорректный кандидат фото");
    const token = process.env.SERVICE_TOKEN?.trim();
    if (!token) throw new AdminHttpError(503, "SERVICE_TOKEN не настроен");

    const before = await snapshotCandidate(id, candidateId);
    if (!before) throw new AdminHttpError(404, "Кандидат фото не найден");

    const response = await fetch(`${getBackendApiUrl()}/internal/catalog/${encodeURIComponent(id)}/photo-candidates/${candidateId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-service-token": token },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    const payload = await response.json().catch(() => ({ error: "Backend returned an invalid response" }));
    if (!response.ok) throw new AdminHttpError(response.status, String(payload.error ?? "Ошибка фотографии"));

    const after = await snapshotCandidate(id, candidateId);
    let auditRecorded = true;
    try {
      await writeAdminAuditEvent(
        admin,
        `catalog.photo-candidate.${body.action}`,
        "location_catalog_photo_candidates",
        `${id}:${candidateId}`,
        before,
        after,
      );
    } catch (auditError) {
      auditRecorded = false;
      console.error("[admin-audit] photo candidate action was applied but audit write failed", auditError);
    }

    return Response.json({ ...payload, auditRecorded });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
