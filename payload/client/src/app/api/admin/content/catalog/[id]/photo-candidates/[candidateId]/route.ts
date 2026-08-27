import { NextRequest } from "next/server";
import { z } from "zod";

import { AdminHttpError, adminErrorResponse, requireAdmin } from "@/admin/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

const schema = z.object({ action: z.enum(["approve", "reject", "reset"]), confirmRights: z.boolean().optional() });

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string; candidateId: string }> }) {
  try {
    await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const body = schema.parse(await req.json());
    const { id, candidateId } = await context.params;
    if (!/^\d+$/.test(candidateId)) throw new AdminHttpError(400, "Некорректный кандидат фото");
    const token = process.env.SERVICE_TOKEN?.trim();
    if (!token) throw new AdminHttpError(503, "SERVICE_TOKEN не настроен");
    const response = await fetch(`${getBackendApiUrl()}/internal/catalog/${encodeURIComponent(id)}/photo-candidates/${candidateId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-service-token": token },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    const payload = await response.json().catch(() => ({ error: "Backend returned an invalid response" }));
    if (!response.ok) throw new AdminHttpError(response.status, String(payload.error ?? "Ошибка фотографии"));
    return Response.json(payload);
  } catch (error) {
    return adminErrorResponse(error);
  }
}
