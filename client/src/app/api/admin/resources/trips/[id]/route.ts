import { NextRequest } from "next/server";

import { AdminHttpError, adminErrorResponse, adminPool, requireAdmin } from "@/admin/server";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(req.headers, ["superadmin", "admin"]);
    const { id } = await context.params;
    const db = adminPool();
    const trip = await db.query(
      `SELECT t.id, t.name, t.description, t.start_date, t.end_date, t.total_budget, t.currency,
              t.workspace_mode, t.settings_json, t.created_at, t.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name
       FROM public.trips t JOIN public.users u ON u.id=t.owner_id WHERE t.id=$1`, [id],
    );
    if (!trip.rows[0]) throw new AdminHttpError(404, "Поездка не найдена");
    const [members, stops, legs, categories, expenses, calendar, bookings, tasks, invites, locations] = await Promise.all([
      db.query(`SELECT m.user_id, u.email, u.name, m.role, m.status, m.location, m.joined_at FROM public.trip_members m JOIN public.users u ON u.id=m.user_id WHERE m.trip_id=$1 ORDER BY m.joined_at`, [id]),
      db.query(`SELECT id, day, time, name, stop_type, city, region, lat, lng, position, created_at FROM public.route_stops WHERE trip_id=$1 ORDER BY day, position`, [id]),
      db.query(`SELECT id, from_stop_id, to_stop_id, mode, duration, distance, via, position FROM public.route_legs WHERE trip_id=$1 ORDER BY position`, [id]),
      db.query(`SELECT id, limit_amount, spent_amount FROM public.budget_categories WHERE trip_id=$1 ORDER BY id`, [id]),
      db.query(`SELECT id, category_id, title, amount, currency, paid_by, created_at, estimated, source, day, item_type FROM public.budget_expenses WHERE trip_id=$1 ORDER BY created_at DESC`, [id]),
      db.query(`SELECT id, date, type, title, tag, position FROM public.calendar_events WHERE trip_id=$1 ORDER BY date, position`, [id]),
      db.query(`SELECT id, type, category, title, amount, currency, status, transport_mode, created_at FROM public.trip_bookings WHERE trip_id=$1 ORDER BY created_at DESC`, [id]),
      db.query(`SELECT id, title, assignee_name, completed, position, created_at, updated_at FROM public.admin_trip_tasks WHERE trip_id=$1 ORDER BY position`, [id]),
      db.query(`SELECT email, status, sent_at FROM public.trip_invites WHERE trip_id=$1 ORDER BY sent_at DESC`, [id]),
      db.query(`SELECT s.catalog_location_id, s.name, s.lat, s.lng, s.position, s.created_at FROM public.trip_location_selections s WHERE s.trip_id=$1 ORDER BY s.position`, [id]),
    ]);
    return Response.json({
      trip: trip.rows[0], members: members.rows, route: { stops: stops.rows, legs: legs.rows },
      budget: { categories: categories.rows, expenses: expenses.rows }, calendar: calendar.rows,
      bookings: bookings.rows, tasks: tasks.rows, invites: invites.rows, locations: locations.rows,
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
