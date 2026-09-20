import { NextRequest } from "next/server";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, adminPool, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";
import { getBackendApiUrl } from "@/lib/backendUrl";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const { id } = await context.params;
    const exists = await adminPool().query("SELECT id, name FROM public.location_catalog WHERE id=$1", [id]);
    if (!exists.rows[0]) throw new AdminHttpError(404, "Место не найдено");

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

    await adminPool().query(
      `UPDATE public.location_catalog
       SET rag_status=$1, rag_indexed_at=CASE WHEN $1='indexed' THEN now() ELSE NULL END
       WHERE id=$2`,
      [rag === "updated" ? "indexed" : "pending", id],
    );

    await withTransaction((client) => writeAdminAudit(client, admin, "catalog.rag-reindex", "location_catalog", id,
      null, { rag, name: exists.rows[0].name }));
    return Response.json({ ok: rag === "updated", rag });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
