import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";

import {
  AdminHttpError,
  adminErrorResponse,
  requireAdmin,
  withTransaction,
  writeAdminAudit,
} from "@/admin/server";
import { ROLE_SETS } from "@/admin/rolePolicy";
import { getBackendApiUrl } from "@/lib/backendUrl";

const assignmentSchema = z.object({
  userId: z.string().trim().min(1),
  startsAt: z.string().datetime({ offset: true }).optional(),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
}).refine((value) => !value.endsAt || !value.startsAt || value.endsAt > value.startsAt, {
  message: "Дата окончания должна быть позже даты начала",
});

async function notifyRealtimeRevocation(tripId: string, userId: string): Promise<boolean> {
  const token = process.env.SERVICE_TOKEN?.trim();
  if (!token) return false;
  try {
    const response = await fetch(`${getBackendApiUrl()}/internal/trips/${encodeURIComponent(tripId)}/revoke-access`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-service-token": token },
      body: JSON.stringify({ userId, reason: "Curator assignment revoked" }),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req.headers, ROLE_SETS.operations);
    const { id } = await context.params;
    const rows = await withTransaction(async (client) => {
      const trip = await client.query("SELECT id FROM public.trips WHERE id=$1", [id]);
      if (!trip.rows[0]) throw new AdminHttpError(404, "Поездка не найдена");
      return client.query(
        `SELECT ca.id, ca.user_id, u.name, u.email, ca.status, ca.starts_at, ca.ends_at,
                ca.revoked_at, ca.created_at, ca.updated_at
         FROM public.trip_curator_assignments ca
         JOIN public.users u ON u.id = ca.user_id
         WHERE ca.trip_id = $1
         ORDER BY ca.created_at DESC`,
        [id],
      );
    });
    return Response.json({ items: rows.rows });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.operations);
    const body = assignmentSchema.parse(await req.json());
    const { id: tripId } = await context.params;
    const row = await withTransaction(async (client) => {
      const trip = await client.query("SELECT id, owner_id FROM public.trips WHERE id=$1 FOR UPDATE", [tripId]);
      if (!trip.rows[0]) throw new AdminHttpError(404, "Поездка не найдена");
      const user = await client.query("SELECT id, name, email FROM public.users WHERE id=$1", [body.userId]);
      if (!user.rows[0]) throw new AdminHttpError(404, "Пользователь не найден");
      const member = await client.query(
        `SELECT 1 FROM public.trip_members WHERE trip_id=$1 AND user_id=$2
         UNION ALL SELECT 1 FROM public.trips WHERE id=$1 AND owner_id=$2 LIMIT 1`,
        [tripId, body.userId],
      );
      if (member.rows[0]) {
        throw new AdminHttpError(409, "Участника поездки нельзя одновременно назначить куратором");
      }

      const current = await client.query(
        `SELECT * FROM public.trip_curator_assignments
         WHERE trip_id=$1 AND user_id=$2 AND status='active' FOR UPDATE`,
        [tripId, body.userId],
      );
      const startsAt = body.startsAt ?? new Date().toISOString();
      const endsAt = body.endsAt ?? null;
      const assignmentId = current.rows[0]?.id ?? randomUUID();
      const updated = current.rows[0]
        ? await client.query(
            `UPDATE public.trip_curator_assignments
             SET starts_at=$1, ends_at=$2, assigned_by=$3, updated_at=now()
             WHERE id=$4
             RETURNING *`,
            [startsAt, endsAt, String(admin.id), assignmentId],
          )
        : await client.query(
            `INSERT INTO public.trip_curator_assignments
               (id, trip_id, user_id, assigned_by, status, starts_at, ends_at)
             VALUES ($1,$2,$3,$4,'active',$5,$6)
             RETURNING *`,
            [assignmentId, tripId, body.userId, String(admin.id), startsAt, endsAt],
          );

      await client.query(
        `INSERT INTO public.trip_group_audit
           (trip_id, actor_kind, actor_ref, event_type, target_ref, details_json)
         VALUES ($1,'admin',$2,'curator.assigned',$3,$4::jsonb)`,
        [tripId, String(admin.id), body.userId, JSON.stringify({ assignmentId, startsAt, endsAt })],
      );
      await writeAdminAudit(
        client,
        admin,
        current.rows[0] ? "curator.update" : "curator.assign",
        "trip_curator_assignments",
        assignmentId,
        current.rows[0] ?? null,
        updated.rows[0],
      );
      return updated.rows[0];
    });
    return Response.json({ ok: true, row }, { status: 201 });
  } catch (error) {
    return adminErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.operations);
    const assignmentId = z.string().trim().min(1).parse(req.nextUrl.searchParams.get("assignmentId"));
    const { id: tripId } = await context.params;
    const revoked = await withTransaction(async (client) => {
      const before = await client.query(
        `SELECT * FROM public.trip_curator_assignments
         WHERE id=$1 AND trip_id=$2 FOR UPDATE`,
        [assignmentId, tripId],
      );
      if (!before.rows[0]) throw new AdminHttpError(404, "Назначение не найдено");
      const after = await client.query(
        `UPDATE public.trip_curator_assignments
         SET status='revoked', revoked_at=now(), updated_at=now()
         WHERE id=$1 RETURNING *`,
        [assignmentId],
      );
      await client.query(
        `INSERT INTO public.trip_group_audit
           (trip_id, actor_kind, actor_ref, event_type, target_ref, details_json)
         VALUES ($1,'admin',$2,'curator.revoked',$3,$4::jsonb)`,
        [tripId, String(admin.id), before.rows[0].user_id, JSON.stringify({ assignmentId })],
      );
      await writeAdminAudit(
        client,
        admin,
        "curator.revoke",
        "trip_curator_assignments",
        assignmentId,
        before.rows[0],
        after.rows[0],
      );
      return after.rows[0] as { user_id: string };
    });
    const realtimeRevoked = await notifyRealtimeRevocation(tripId, String(revoked.user_id));
    return Response.json({ ok: true, realtimeRevoked });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
