import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const schema = z.object({
  tripId: z.string().trim().min(1).max(200),
  userId: z.string().trim().min(1).max(200),
}).strict();

/** Promote a current trip member. Ownership and organizer role must agree. */
export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.operations);
    const { tripId, userId } = schema.parse(await req.json());
    const result = await withTransaction(async (client) => {
      // This lock serializes concurrent promotions for a given trip.
      const tripResult = await client.query<{ id: string; owner_id: string; name: string; workspace_mode: string }>(
        `SELECT id::text, owner_id::text, name, workspace_mode
         FROM public.trips WHERE id = $1 FOR UPDATE`, [tripId],
      );
      const trip = tripResult.rows[0];
      if (!trip) throw new AdminHttpError(404, "Поездка не найдена");
      if (trip.workspace_mode !== "group") throw new AdminHttpError(409, "Смена организатора доступна только для групповых поездок");

      const currentMembers = await client.query<{ user_id: string; role: string; status: string | null }>(
        `SELECT user_id::text, role, status FROM public.trip_members WHERE trip_id=$1 ORDER BY user_id FOR UPDATE`,
        [tripId],
      );
      const target = currentMembers.rows.find((member) => member.user_id === userId);
      if (!target) throw new AdminHttpError(409, "Новый организатор должен быть участником этой поездки");
      // Invite acceptance inserts an actual member with status="planning".
      // Membership, not the user journey stage, determines eligibility.
      const oldOwner = trip.owner_id;
      const oldOwnerMember = currentMembers.rows.find((member) => member.user_id === oldOwner);
      if (!oldOwnerMember) throw new AdminHttpError(409, "Текущий владелец отсутствует среди участников; требуется исправить данные");

      if (oldOwner === userId) return { changed: false, tripId, organizerId: userId };

      // The partial unique index trip_members_one_organizer_031_idx requires
      // demotion before promotion, both in the same transaction.
      await client.query("UPDATE public.trip_members SET role='member' WHERE trip_id=$1 AND role='organizer'", [tripId]);
      const promoted = await client.query(
        `UPDATE public.trip_members SET role='organizer' WHERE trip_id=$1 AND user_id=$2 RETURNING user_id`,
        [tripId, userId],
      );
      if (promoted.rowCount !== 1) throw new AdminHttpError(409, "Не удалось назначить организатора");
      await client.query("UPDATE public.trips SET owner_id=$1, updated_at=now() WHERE id=$2", [userId, tripId]);

      await writeAdminAudit(client, admin, "trip.organizer.transfer", "members", tripId,
        { trip_id: tripId, organizer_id: oldOwner }, { trip_id: tripId, organizer_id: userId });
      return { changed: true, tripId, organizerId: userId };
    });
    return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
