import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  isVerified: z.boolean().optional(),
  profileComplete: z.boolean().optional(),
  onboardingStep: z.number().int().min(0).max(20).optional(),
}).refine((value) => Object.keys(value).length > 0, "Нет изменений");

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.operations);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query(
        `SELECT id, email, name, is_verified, profile_complete, onboarding_step
         FROM public.users WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (!before.rows[0]) throw new AdminHttpError(404, "Пользователь не найден");
      const current = before.rows[0];
      const updated = await client.query(
        `UPDATE public.users
         SET name=$1, is_verified=$2, profile_complete=$3, onboarding_step=$4, updated_at=now()
         WHERE id=$5
         RETURNING id, email, name, is_verified, profile_complete, onboarding_step, updated_at`,
        [
          body.name ?? current.name,
          body.isVerified ?? current.is_verified,
          body.profileComplete ?? current.profile_complete,
          body.onboardingStep ?? current.onboarding_step,
          id,
        ],
      );
      await writeAdminAudit(client, admin, "user.update", "users", id, current, updated.rows[0]);
      return updated.rows[0];
    });
    return Response.json({ ok: true, row });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
