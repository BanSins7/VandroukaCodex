import { NextRequest } from "next/server";

import { hasPublishableCatalogPhotoSql } from "@/admin/catalogPhoto";
import { adminErrorResponse, adminPool, requireAdmin } from "@/admin/server";

const ranges = new Set(["7d", "30d", "90d", "365d", "all"]);

function daysFor(range: string): number | null {
  if (range === "all") return null;
  return ({ "7d": 7, "30d": 30, "90d": 90, "365d": 365 } as Record<string, number>)[range] ?? 30;
}

function periodCondition(column: string, days: number | null): string {
  return days === null ? "" : ` WHERE ${column} >= now() - make_interval(days => $1::int)`;
}

function timelineQuery(days: number | null): { sql: string; params: unknown[] } {
  if (days === null) {
    return {
      sql: `WITH bounds AS (
          SELECT LEAST(
            COALESCE((SELECT min(created_at)::date FROM public.users), current_date),
            COALESCE((SELECT min(created_at)::date FROM public.trips), current_date),
            COALESCE((SELECT min(created_at)::date FROM public.messages), current_date)
          ) AS first_day
        ), dates AS (
          SELECT generate_series(first_day, current_date, interval '1 day')::date AS day FROM bounds
        )
        SELECT to_char(d.day, 'DD.MM.YY') AS day,
          (SELECT count(*)::int FROM public.users u WHERE u.created_at::date=d.day) AS users,
          (SELECT count(*)::int FROM public.trips t WHERE t.created_at::date=d.day) AS trips,
          (SELECT count(*)::int FROM public.messages m WHERE m.created_at::date=d.day) AS messages
        FROM dates d ORDER BY d.day`,
      params: [],
    };
  }

  return {
    sql: `WITH dates AS (
        SELECT generate_series((current_date - ($1::int - 1)), current_date, interval '1 day')::date AS day
      )
      SELECT to_char(d.day, 'DD.MM') AS day,
        (SELECT count(*)::int FROM public.users u WHERE u.created_at::date=d.day) AS users,
        (SELECT count(*)::int FROM public.trips t WHERE t.created_at::date=d.day) AS trips,
        (SELECT count(*)::int FROM public.messages m WHERE m.created_at::date=d.day) AS messages
      FROM dates d ORDER BY d.day`,
    params: [days],
  };
}

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req.headers);
    const range = ranges.has(req.nextUrl.searchParams.get("range") ?? "") ? req.nextUrl.searchParams.get("range")! : "30d";
    const days = daysFor(range);
    const db = adminPool();
    const periodParams = days === null ? [] : [days];
    const timeline = timelineQuery(days);
    const hasPhoto = hasPublishableCatalogPhotoSql("l", "p");

    const [totals, timelineResult, tripModes, catalogCategories, queue, pendingBlog, periodBounds] = await Promise.all([
      db.query(`SELECT
        (SELECT count(*)::int FROM public.users) AS users,
        (SELECT count(*)::int FROM public.users WHERE is_verified) AS verified_users,
        (SELECT count(*)::int FROM public.users${periodCondition("created_at", days)}) AS new_users,
        (SELECT count(*)::int FROM public.trips) AS trips,
        (SELECT count(*)::int FROM public.trips${periodCondition("created_at", days)}) AS new_trips,
        (SELECT count(*)::int FROM public.messages) AS messages,
        (SELECT count(*)::int FROM public.messages${periodCondition("created_at", days)}) AS new_messages,
        (SELECT count(*)::int FROM public.location_catalog) AS catalog,
        (SELECT count(*)::int FROM public.location_catalog WHERE is_active) AS active_catalog,
        (SELECT count(*)::int FROM public.location_catalog l WHERE ${hasPhoto}) AS catalog_with_photos`, periodParams),
      db.query(timeline.sql, timeline.params),
      db.query("SELECT workspace_mode AS label, count(*)::int AS value FROM public.trips GROUP BY workspace_mode ORDER BY value DESC"),
      db.query("SELECT category AS label, count(*)::int AS value FROM public.location_catalog GROUP BY category ORDER BY value DESC"),
      db.query(`SELECT
        (SELECT count(*)::int FROM public.escort_requests WHERE status NOT IN ('done','closed')) AS open_escort,
        (SELECT count(*)::int FROM public.messages WHERE is_deleted) AS deleted_messages,
        (SELECT count(*)::int FROM public.location_catalog l WHERE l.is_active AND NOT ${hasPhoto}) AS places_without_photos`),
      db.query("SELECT count(*)::int AS pending_blog FROM cms.blog_posts WHERE status='pending'")
        .catch(() => ({ rows: [{ pending_blog: null }] })),
      db.query(`SELECT now() AS end_at,
        CASE WHEN $1::int IS NULL THEN LEAST(
          COALESCE((SELECT min(created_at) FROM public.users), now()),
          COALESCE((SELECT min(created_at) FROM public.trips), now()),
          COALESCE((SELECT min(created_at) FROM public.messages), now())
        ) ELSE now() - make_interval(days => $1::int) END AS start_at`, [days]),
    ]);

    return Response.json({
      range,
      period: { start: periodBounds.rows[0].start_at, end: periodBounds.rows[0].end_at },
      totals: totals.rows[0],
      timeline: timelineResult.rows,
      distributions: { tripModes: tripModes.rows, catalogCategories: catalogCategories.rows },
      queue: { ...queue.rows[0], pending_blog: pendingBlog.rows[0]?.pending_blog ?? null },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
