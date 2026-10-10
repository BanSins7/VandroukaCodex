import { NextRequest } from "next/server";

import { RESOURCE_ROLE_POLICY } from "@/admin/rolePolicy";
import { AdminHttpError, adminErrorResponse, adminPool, requireAdmin } from "@/admin/server";

const AUDIT_PUBLIC_FIELDS = new Set([
  "id", "name", "title", "description", "start_date", "end_date", "workspace_mode",
  "total_budget", "currency", "content_status", "is_active", "is_verified", "is_deleted",
  "status", "owner_id", "organizer_id", "tag", "summary", "position", "is_published",
  "city", "region", "address", "rating", "role", "alesya_enabled", "email", "trip_id",
]);
function safeAuditSnapshot(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value).filter(([key]) => AUDIT_PUBLIC_FIELDS.has(key)));
}

/**
 * Admin-only grouped read model. Parents are paginated independently from the
 * child records; expanding one row loads that single parent's children.
 * The existing flat CSV/export API remains available without alteration.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ resource: string }> }) {
  try {
    const { resource } = await context.params;
    if (resource !== "members" && resource !== "friends" && resource !== "messages" && resource !== "audit") throw new AdminHttpError(404, "Раздел не найден");
    await requireAdmin(req.headers, RESOURCE_ROLE_POLICY[resource]);

    const rawId = (req.nextUrl.searchParams.get("id") ?? "").trim();
    const db = adminPool();
    if (resource === "audit") {
      // Only the superadministrator may browse the complete audit timeline.
      const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
      const rawPage = Number.parseInt(req.nextUrl.searchParams.get("page") ?? "1", 10);
      const page = Number.isFinite(rawPage) ? Math.min(Math.max(rawPage, 1), 1000000) : 1;
      const limit = rawId ? 40 : 30;
      const offset = (page - 1) * limit;
      if (rawId) {
        if (rawId.length > 200) throw new AdminHttpError(400, "Некорректный администратор");
        const clauses = ["lower(admin_email) = lower($1)"];
        const values: (string | number)[] = [rawId];
        if (q) {
          values.push(`%${q}%`);
          clauses.push(`(action ILIKE $2 OR resource ILIKE $2 OR resource_id ILIKE $2)`);
        }
        const where = `WHERE ${clauses.join(" AND ")}`;
        const [data, total] = await Promise.all([
          db.query(
            `SELECT id::text, admin_email, admin_role, action, resource, resource_id,
                    before_json, after_json, created_at
             FROM public.admin_audit_log ${where}
             ORDER BY created_at DESC, id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
            [...values, limit, offset],
          ),
          db.query(`SELECT count(*)::int AS total FROM public.admin_audit_log ${where}`, values),
        ]);
        const safeRows = data.rows.map(({ before_json, after_json, ...item }) => ({
          ...item, before_json: safeAuditSnapshot(before_json), after_json: safeAuditSnapshot(after_json),
        }));
        return Response.json({ rows: safeRows, total: Number(total.rows[0]?.total ?? 0), page, limit }, { headers: { "Cache-Control": "no-store" } });
      }
      const where = q ? `WHERE (admin_email ILIKE $1 OR action ILIKE $1 OR resource ILIKE $1 OR resource_id ILIKE $1)` : "";
      const values = q ? [`%${q}%`] : [];
      const [data, total] = await Promise.all([
        db.query(
          `SELECT admin_email AS id, admin_email AS title,
                  max(admin_role) AS subtitle, count(*)::int AS count,
                  max(created_at) AS last_action_at
           FROM public.admin_audit_log ${where}
           GROUP BY admin_email ORDER BY last_action_at DESC, admin_email ASC
           LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
          [...values, limit, offset],
        ),
        db.query(`SELECT count(DISTINCT admin_email)::int AS total FROM public.admin_audit_log ${where}`, values),
      ]);
      return Response.json({ rows: data.rows, total: Number(total.rows[0]?.total ?? 0), page, limit }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resource === "messages") {
      const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
      const rawPage = Number.parseInt(req.nextUrl.searchParams.get("page") ?? "1", 10);
      const page = Number.isFinite(rawPage) ? Math.min(Math.max(rawPage, 1), 1000000) : 1;
      const limit = rawId ? 50 : 30;
      const offset = (page - 1) * limit;
      const searchWhere = q
        ? ` AND (t.name ILIKE $1 OR m.text ILIKE $1 OR m.user_name ILIKE $1 OR COALESCE(u.email, '') ILIKE $1)`
        : "";
      const searchValues = q ? [`%${q}%`] : [];
      if (rawId) {
        if (rawId.length > 200) throw new AdminHttpError(400, "Некорректный идентификатор");
        // Newest first; stable tie-breaker avoids duplicate/omitted messages on ties.
        const where = `WHERE m.trip_id = $${searchValues.length + 1}${searchWhere}`;
        const values = [...searchValues, rawId];
        const [data, total] = await Promise.all([
          db.query(
            `SELECT m.id::text, m.trip_id::text, m.user_name AS author, u.email AS author_email,
                    m.text, m.type, m.is_deleted, m.created_at, m.edited_at
             FROM public.messages m
             JOIN public.trips t ON t.id=m.trip_id
             LEFT JOIN public.users u ON u.id=m.user_id
             ${where}
             ORDER BY m.created_at DESC, m.id DESC
             LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
            [...values, limit, offset],
          ),
          db.query(
            `SELECT count(*)::int AS total FROM public.messages m
             JOIN public.trips t ON t.id=m.trip_id
             LEFT JOIN public.users u ON u.id=m.user_id ${where}`,
            values,
          ),
        ]);
        return Response.json({ rows: data.rows, total: Number(total.rows[0]?.total ?? 0), page, limit }, { headers: { "Cache-Control": "no-store" } });
      }
      const joins = `FROM public.messages m
             JOIN public.trips t ON t.id=m.trip_id
             LEFT JOIN public.users u ON u.id=m.user_id`;
      const where = q ? `WHERE (t.name ILIKE $1 OR m.text ILIKE $1 OR m.user_name ILIKE $1 OR COALESCE(u.email, '') ILIKE $1)` : "";
      const [data, total] = await Promise.all([
        db.query(
          `SELECT t.id::text AS id, t.name AS title, count(m.id)::int AS count,
                  max(m.created_at) AS last_message_at
           ${joins} ${where}
           GROUP BY t.id, t.name
           ORDER BY last_message_at DESC, t.id ASC
           LIMIT $${searchValues.length + 1} OFFSET $${searchValues.length + 2}`,
          [...searchValues, limit, offset],
        ),
        db.query(`SELECT count(DISTINCT m.trip_id)::int AS total ${joins} ${where}`, searchValues),
      ]);
      return Response.json({ rows: data.rows, total: Number(total.rows[0]?.total ?? 0), page, limit }, { headers: { "Cache-Control": "no-store" } });
    }
    if (rawId) {
      if (rawId.length > 200) throw new AdminHttpError(400, "Некорректный идентификатор");
      const rows = resource === "members"
        ? await db.query(
            `SELECT m.trip_id::text, m.user_id::text, u.email, u.name, m.role, m.status, m.joined_at,
                    (m.user_id = t.owner_id) AS is_owner
             FROM public.trip_members m
             JOIN public.users u ON u.id = m.user_id
             JOIN public.trips t ON t.id = m.trip_id
             WHERE m.trip_id = $1
             ORDER BY CASE WHEN m.user_id = t.owner_id THEN 0 ELSE 1 END, m.joined_at ASC, u.email ASC`,
            [rawId],
          )
        : await db.query(
            `SELECT f.friend_id::text, u.email AS friend_email, u.name AS friend_name,
                    f.shared_count, f.created_at AS became_friends_at
             FROM public.friendships f
             JOIN public.users u ON u.id = f.friend_id
             WHERE f.user_id = $1
             ORDER BY f.created_at DESC, u.email ASC`,
            [rawId],
          );
      return Response.json({ rows: rows.rows }, { headers: { "Cache-Control": "no-store" } });
    }

    const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
    const pageNumber = Number.parseInt(req.nextUrl.searchParams.get("page") ?? "1", 10);
    const page = Number.isFinite(pageNumber) ? Math.min(Math.max(pageNumber, 1), 1000000) : 1;
    const limit = 30;
    const offset = (page - 1) * limit;
    const match = `%${q}%`;
    const where = resource === "members"
      ? `(t.name ILIKE $1 OR t.id::text ILIKE $1 OR EXISTS (
          SELECT 1 FROM public.trip_members fm JOIN public.users fu ON fu.id=fm.user_id
          WHERE fm.trip_id=t.id AND (fu.email ILIKE $1 OR fu.name ILIKE $1)))`
      : `(u.email ILIKE $1 OR u.name ILIKE $1 OR EXISTS (
          SELECT 1 FROM public.friendships ff JOIN public.users fu ON fu.id=ff.friend_id
          WHERE ff.user_id=u.id AND (fu.email ILIKE $1 OR fu.name ILIKE $1)))`;
    const from = resource === "members" ? "public.trips t" : "public.users u";
    const eligible = resource === "members"
      ? "EXISTS (SELECT 1 FROM public.trip_members m WHERE m.trip_id=t.id)"
      : "EXISTS (SELECT 1 FROM public.friendships f WHERE f.user_id=u.id)";
    const filter = `WHERE ${eligible}${q ? ` AND ${where}` : ""}`;
    const values = q ? [match] : [];
    const dataSql = resource === "members"
      ? `SELECT t.id::text AS id, t.name AS title, owner.email AS subtitle,
                (SELECT count(*)::int FROM public.trip_members m WHERE m.trip_id=t.id) AS count
         FROM ${from} LEFT JOIN public.users owner ON owner.id=t.owner_id
         ${filter} ORDER BY t.created_at DESC, t.id ASC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`
      : `SELECT u.id::text AS id, COALESCE(NULLIF(u.name, ''), u.email) AS title, u.email AS subtitle,
                (SELECT count(*)::int FROM public.friendships f WHERE f.user_id=u.id) AS count
         FROM ${from} ${filter} ORDER BY u.email ASC, u.id ASC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`;
    const [data, total] = await Promise.all([
      db.query(dataSql, [...values, limit, offset]),
      db.query(`SELECT count(*)::int AS total FROM ${from} ${filter}`, values),
    ]);
    return Response.json({ rows: data.rows, total: Number(total.rows[0]?.total ?? 0), page, limit }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
