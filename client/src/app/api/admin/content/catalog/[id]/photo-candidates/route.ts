import { NextRequest } from "next/server";
import { z } from "zod";

import { AdminHttpError, adminErrorResponse, requireAdmin } from "@/admin/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

const searchSchema = z.object({
  providers: z.array(z.enum(["wikimedia", "openverse", "pexels", "unsplash"])).max(4).optional(),
  perProvider: z.number().int().min(1).max(20).optional(),
});

async function backend(path: string, init?: RequestInit): Promise<Response> {
  const token = process.env.SERVICE_TOKEN?.trim();
  if (!token) throw new AdminHttpError(503, "SERVICE_TOKEN не настроен");
  const response = await fetch(`${getBackendApiUrl()}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "x-service-token": token, ...(init?.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const payload = await response.json().catch(() => ({ error: "Backend returned an invalid response" }));
  if (!response.ok) throw new AdminHttpError(response.status, String(payload.error ?? "Ошибка поиска фотографий"));
  return Response.json(payload, { status: response.status });
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const { id } = await context.params;
    return backend(`/internal/catalog/${encodeURIComponent(id)}/photo-candidates`);
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req.headers, ["superadmin", "admin", "content-manager"]);
    const body = searchSchema.parse(await req.json().catch(() => ({})));
    const { id } = await context.params;
    return backend(`/internal/catalog/${encodeURIComponent(id)}/photo-candidates/search`, { method: "POST", body: JSON.stringify(body) });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
