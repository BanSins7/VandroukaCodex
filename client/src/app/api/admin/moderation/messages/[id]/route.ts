import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({ isDeleted: z.boolean() });

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.moderation);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query("SELECT id, is_deleted, deleted_by FROM public.messages WHERE id=$1 FOR UPDATE", [id]);
      if (!before.rows[0]) throw new AdminHttpError(404, "Сообщение не найдено");
      const updated = await client.query(
        "UPDATE public.messages SET is_deleted=$1, deleted_by=NULL WHERE id=$2 RETURNING id, is_deleted, deleted_by",
        [body.isDeleted, id],
      );
      await writeAdminAudit(client, admin, body.isDeleted ? "message.hide" : "message.restore", "messages", id, before.rows[0], updated.rows[0]);
      return updated.rows[0];
    });
    return Response.json({ ok: true, row });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
