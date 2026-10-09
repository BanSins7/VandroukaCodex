import { NextRequest } from "next/server";
import { z } from "zod";

import { ROLE_SETS } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((text) => {
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month && date.getUTCDate() === day;
}, "Некорректная календарная дата").nullable();
const schema = z.object({
  name: z.string().trim().min(1).max(240).optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  totalBudget: z.number().min(0).max(100_000_000).optional(),
  currency: z.enum(["BYN", "RUB", "USD", "EUR"]).optional(),
  workspaceMode: z.enum(["solo", "group"]).optional(),
}).refine((value) => Object.keys(value).length > 0, "Нет изменений");

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin(req.headers, ROLE_SETS.operations);
    const body = schema.parse(await req.json());
    const { id } = await context.params;
    const row = await withTransaction(async (client) => {
      const before = await client.query(
        `SELECT id, name, to_char(start_date::date, 'YYYY-MM-DD') AS start_date,
                to_char(end_date::date, 'YYYY-MM-DD') AS end_date, total_budget, currency, workspace_mode
         FROM public.trips WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (!before.rows[0]) throw new AdminHttpError(404, "Поездка не найдена");
      const current = before.rows[0];
      const startDate = body.startDate !== undefined ? body.startDate : current.start_date;
      const endDate = body.endDate !== undefined ? body.endDate : current.end_date;
      if (startDate && endDate && String(endDate).slice(0, 10) < String(startDate).slice(0, 10)) {
        throw new AdminHttpError(400, "Дата окончания не может быть раньше даты начала");
      }
      const updated = await client.query(
        `UPDATE public.trips
         SET name=$1, start_date=$2::date, end_date=$3::date, total_budget=$4, currency=$5,
             workspace_mode=$6, updated_at=now()
         WHERE id=$7
         RETURNING id, name, to_char(start_date::date, 'YYYY-MM-DD') AS start_date,
                   to_char(end_date::date, 'YYYY-MM-DD') AS end_date, total_budget, currency, workspace_mode, updated_at`,
        [
          body.name ?? current.name,
          startDate,
          endDate,
          body.totalBudget ?? Number(current.total_budget),
          body.currency ?? current.currency,
          body.workspaceMode ?? current.workspace_mode,
          id,
        ],
      );
      await writeAdminAudit(client, admin, "trip.update", "trips", id, current, updated.rows[0]);
      return updated.rows[0];
    });
    return Response.json({ ok: true, row });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
