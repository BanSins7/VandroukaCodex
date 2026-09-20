import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({ status: z.enum(["new", "processing", "approved", "rejected", "closed"]) });

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.content);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query("SELECT id, status FROM public.partner_requests WHERE id=$1 FOR UPDATE", [id]);
      if (!before.rows[0]) throw new AdminHttpError(404, "Заявка не найдена");
      const updated = await client.query(
        "UPDATE public.partner_requests SET status=$1, updated_at=now() WHERE id=$2 RETURNING id, status, updated_at",
        [body.status, id],
      );
      await writeAdminAudit(client, admin, "partner-request.status", "partner_requests", id, before.rows[0], updated.rows[0]);
      return updated.rows[0];
    });
    return Response.json({ ok: true, row });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
