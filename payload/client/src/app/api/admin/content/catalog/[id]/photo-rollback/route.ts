import { NextRequest } from "next/server";

import { AdminHttpError, adminErrorResponse, requireAdmin } from "@/admin/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const { id } = await context.params;
    const token = process.env.SERVICE_TOKEN?.trim();
    if (!token) throw new AdminHttpError(503, "SERVICE_TOKEN не настроен");
    const response = await fetch(`${getBackendApiUrl()}/internal/catalog/${encodeURIComponent(id)}/photo-rollback`, {
      method: "POST",
      headers: { "x-service-token": token },
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
    const payload = await response.json().catch(() => ({ error: "Backend returned an invalid response" }));
    if (!response.ok) throw new AdminHttpError(response.status, String(payload.error ?? "Откат фото не выполнен"));
    return Response.json(payload);
  } catch (error) {
    return adminErrorResponse(error);
  }
}
