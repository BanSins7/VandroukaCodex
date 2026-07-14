import { NextRequest } from "next/server";

import { ADMIN_RESOURCES, RESOURCE_DEFINITIONS, type AdminResource } from "@/admin/resources";
import { AdminHttpError, adminErrorResponse, adminPool, csvResponse, requireAdmin } from "@/admin/server";

export async function GET(req: NextRequest, context: { params: Promise<{ resource: string }> }) {
  try {
    const { resource: rawResource } = await context.params;
    if (!ADMIN_RESOURCES.includes(rawResource as AdminResource)) throw new AdminHttpError(404, "Раздел не найден");
    const resource = rawResource as AdminResource;
    const definition = RESOURCE_DEFINITIONS[resource];
    await requireAdmin(req.headers, definition.roles);

    const search = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
    const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "json";
    const rawLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "50", 10);
    const requestedLimit = Number.isFinite(rawLimit) ? rawLimit : 50;
    const limit = format === "csv" ? Math.min(Math.max(requestedLimit, 1), 5000) : Math.min(Math.max(requestedLimit, 1), 100);
    const rawPage = Number.parseInt(req.nextUrl.searchParams.get("page") ?? "1", 10);
    const page = Math.max(Number.isFinite(rawPage) ? rawPage : 1, 1);
    const offset = (page - 1) * limit;
    const where = search && definition.search ? ` WHERE ${definition.search}` : "";
    const params = search && definition.search ? [`%${search}%`] : [];
    const group = definition.group ? ` GROUP BY ${definition.group}` : "";

    const [data, total] = await Promise.all([
      adminPool().query(`${definition.select}${where}${group} ORDER BY ${definition.order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, limit, offset]),
      adminPool().query(`SELECT count(*)::int AS total FROM (${definition.select}${where}${group}) admin_resource_rows`, params),
    ]);

    if (format === "csv") return csvResponse(data.rows, `vandrouka-${resource}.csv`);
    return Response.json({ resource, rows: data.rows, total: Number(total.rows[0]?.total ?? 0), page, limit });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
