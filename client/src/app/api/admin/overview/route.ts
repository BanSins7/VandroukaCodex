import { NextRequest } from "next/server";

import { adminErrorResponse, adminPool, requireAdmin } from "@/admin/server";

const ranges = new Set(["7d", "30d", "90d", "365d", "all"]);

function daysFor(range: string): number {
  return ({ "7d": 7, "30d": 30, "90d": 90, "365d": 365, all: 3650 } as Record<string, number>)[range] ?? 30;
}

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req.headers);
    const range = ranges.has(req.nextUrl.searchParams.get("range") ?? "") ? req.nextUrl.searchParams.get("range")! : "30d";
    const days = daysFor(range);
    const db = adminPool();

    const [totals, timeline, tripModes, bookingStatuses, catalogCategories, queue, pendingBlog] = await Promise.all([
      db.query(`SELECT
        (SELECT count(*)::int FROM public.users) AS users,
        (SELECT count(*)::int FROM public.users WHERE is_verified) AS verified_users,
        (SELECT count(*)::int FROM public.users WHERE created_at >= now() - ($1 || ' days')::interval) AS new_users,
        (SELECT count(*)::int FROM public.trips) AS trips,
        (SELECT count(*)::int FROM public.trips WHERE created_at >= now() - ($1 || ' days')::interval) AS new_trips,
        (SELECT count(*)::int FROM public.messages) AS messages,
        (SELECT count(*)::int FROM public.messages WHERE created_at >= now() - ($1 || ' days')::interval) AS new_messages,
        (SELECT count(*)::int FROM public.trip_bookings) AS bookings,
        (SELECT count(*)::int FROM public.trip_bookings WHERE created_at >= now() - ($1 || ' days')::interval) AS new_bookings,
        (SELECT count(*)::int FROM public.location_catalog) AS catalog,
        (SELECT count(*)::int FROM public.location_catalog WHERE is_active) AS active_catalog,
        (SELECT count(DISTINCT catalog_id)::int FROM public.location_catalog_photos) AS catalog_with_photos`, [days]),
      db.query(`WITH dates AS (
          SELECT generate_series((current_date - ($1::int - 1)), current_date, interval '1 day')::date AS day
        )
        SELECT to_char(d.day, 'DD.MM') AS day,
          (SELECT count(*)::int FROM public.users u WHERE u.created_at::date=d.day) AS users,
          (SELECT count(*)::int FROM public.trips t WHERE t.created_at::date=d.day) AS trips,
          (SELECT count(*)::int FROM public.messages m WHERE m.created_at::date=d.day) AS messages,
          (SELECT count(*)::int FROM public.trip_bookings b WHERE b.created_at::date=d.day) AS bookings
        FROM dates d ORDER BY d.day`, [Math.min(days, 365)]),
      db.query("SELECT workspace_mode AS label, count(*)::int AS value FROM public.trips GROUP BY workspace_mode ORDER BY value DESC"),
      db.query("SELECT status AS label, count(*)::int AS value FROM public.trip_bookings GROUP BY status ORDER BY value DESC"),
      db.query("SELECT category AS label, count(*)::int AS value FROM public.location_catalog GROUP BY category ORDER BY value DESC"),
      db.query(`SELECT
        (SELECT count(*)::int FROM public.escort_requests WHERE status NOT IN ('done','closed')) AS open_escort,
        (SELECT count(*)::int FROM public.messages WHERE is_deleted) AS deleted_messages,
        (SELECT count(*)::int FROM public.location_catalog l WHERE l.is_active AND NOT EXISTS
          (SELECT 1 FROM public.location_catalog_photos p WHERE p.catalog_id=l.id)) AS places_without_photos`),
      db.query("SELECT count(*)::int AS pending_blog FROM cms.blog_posts WHERE status='pending'")
        .catch(() => ({ rows: [{ pending_blog: null }] })),
    ]);

    return Response.json({
      range,
      totals: totals.rows[0],
      timeline: timeline.rows,
      distributions: { tripModes: tripModes.rows, bookingStatuses: bookingStatuses.rows, catalogCategories: catalogCategories.rows },
      queue: { ...queue.rows[0], pending_blog: pendingBlog.rows[0]?.pending_blog ?? null },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
