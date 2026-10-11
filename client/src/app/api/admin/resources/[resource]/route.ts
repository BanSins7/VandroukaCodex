import { NextRequest } from "next/server";

import { hasPublishableCatalogPhotoSql } from "@/admin/catalogPhoto";
import { ADMIN_RESOURCES, RESOURCE_DEFINITIONS, type AdminResource } from "@/admin/resources";
import { AdminHttpError, adminErrorResponse, adminPool, csvResponse, requireAdmin } from "@/admin/server";

type CatalogFilterOptions = {
  cities: string[];
  regions: string[];
  categories: string[];
  unescoStatuses: string[];
  contentStatuses: string[];
  ragStatuses: string[];
};

function trimmedFilter(req: NextRequest, name: string, max = 160) {
  return (req.nextUrl.searchParams.get(name) ?? "").trim().slice(0, max);
}

function catalogConditions(req: NextRequest, params: unknown[]) {
  const conditions: string[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  const category = trimmedFilter(req, "category", 40);
  if (["culture", "food", "nature", "entertainment"].includes(category)) {
    conditions.push(`l.category = ${add(category)}`);
  }

  const city = trimmedFilter(req, "city");
  if (city) conditions.push(`btrim(COALESCE(l.city, '')) = ${add(city)}`);

  const region = trimmedFilter(req, "region");
  if (region) conditions.push(`btrim(COALESCE(l.region, '')) = ${add(region)}`);

  const unesco = trimmedFilter(req, "unesco", 64);
  if (unesco === "none") conditions.push(`(l.unesco_status IS NULL OR btrim(l.unesco_status) = '' OR l.unesco_status = 'none')`);
  else if (unesco) {
    conditions.push(`l.unesco_status = ${add(unesco)}`);
    // Imported calendar route points are not UNESCO heritage entries.
    // Keep them editable in the full catalog, but exclude them from UNESCO facets.
    conditions.push(`NOT (l.id LIKE 'event-2024-%' AND ('calendar-event' = ANY(COALESCE(l.theme_tags, ARRAY[]::text[])) OR l.source_tags @> ARRAY['event','calendar']::text[]))`);
  }

  const contentStatus = trimmedFilter(req, "contentStatus", 40);
  if (["draft", "pending", "published", "rejected", "archived"].includes(contentStatus)) {
    conditions.push(`l.content_status = ${add(contentStatus)}`);
  }

  const active = trimmedFilter(req, "active", 10);
  if (active === "yes") conditions.push(`l.is_active = true`);
  if (active === "no") conditions.push(`l.is_active = false`);

  const photo = trimmedFilter(req, "photo", 10);
  if (photo === "yes") conditions.push(hasPublishableCatalogPhotoSql("l", "fp"));
  if (photo === "no") conditions.push(`NOT ${hasPublishableCatalogPhotoSql("l", "fp")}`);

  const candidates = trimmedFilter(req, "candidates", 10);
  if (candidates === "yes") {
    conditions.push(`EXISTS (SELECT 1 FROM public.location_catalog_photo_candidates fpc WHERE fpc.catalog_id=l.id AND fpc.status='candidate')`);
  }
  if (candidates === "no") {
    conditions.push(`NOT EXISTS (SELECT 1 FROM public.location_catalog_photo_candidates fpc WHERE fpc.catalog_id=l.id AND fpc.status='candidate')`);
  }

  const rag = trimmedFilter(req, "rag", 64);
  if (rag === "none") conditions.push(`(l.rag_status IS NULL OR l.rag_status = '')`);
  else if (rag) conditions.push(`l.rag_status = ${add(rag)}`);

  return conditions;
}

async function loadCatalogFilterOptions(): Promise<CatalogFilterOptions> {
  const result = await adminPool().query<{
    cities: string[] | null;
    regions: string[] | null;
    categories: string[] | null;
    unesco_statuses: string[] | null;
    content_statuses: string[] | null;
    rag_statuses: string[] | null;
  }>(`
    SELECT
      COALESCE(array_agg(DISTINCT btrim(city) ORDER BY btrim(city)) FILTER (WHERE city IS NOT NULL AND btrim(city) <> ''), ARRAY[]::text[]) AS cities,
      COALESCE(array_agg(DISTINCT btrim(region) ORDER BY btrim(region)) FILTER (WHERE region IS NOT NULL AND btrim(region) <> ''), ARRAY[]::text[]) AS regions,
      COALESCE(array_agg(DISTINCT category ORDER BY category) FILTER (WHERE category IS NOT NULL AND category <> ''), ARRAY[]::text[]) AS categories,
      COALESCE(array_agg(DISTINCT unesco_status ORDER BY unesco_status) FILTER (WHERE unesco_status IS NOT NULL AND btrim(unesco_status) <> '' AND unesco_status <> 'none'), ARRAY[]::text[]) AS unesco_statuses,
      COALESCE(array_agg(DISTINCT content_status ORDER BY content_status) FILTER (WHERE content_status IS NOT NULL AND content_status <> ''), ARRAY[]::text[]) AS content_statuses,
      COALESCE(array_agg(DISTINCT rag_status ORDER BY rag_status) FILTER (WHERE rag_status IS NOT NULL AND rag_status <> ''), ARRAY[]::text[]) AS rag_statuses
    FROM public.location_catalog
  `);
  const row = result.rows[0];
  return {
    cities: row?.cities ?? [],
    regions: row?.regions ?? [],
    categories: row?.categories ?? [],
    unescoStatuses: row?.unesco_statuses ?? [],
    contentStatuses: row?.content_statuses ?? [],
    ragStatuses: row?.rag_statuses ?? [],
  };
}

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

    const params: unknown[] = [];
    const conditions: string[] = [];
    if (search && definition.search) {
      params.push(`%${search}%`);
      conditions.push(definition.search);
    }
    if (resource === "catalog") conditions.push(...catalogConditions(req, params));

    const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
    const group = definition.group ? ` GROUP BY ${definition.group}` : "";
    const listParams = [...params, limit, offset];

    const [data, total, catalogFilters] = await Promise.all([
      adminPool().query(`${definition.select}${where}${group} ORDER BY ${definition.order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, listParams),
      adminPool().query(`SELECT count(*)::int AS total FROM (${definition.select}${where}${group}) admin_resource_rows`, params),
      resource === "catalog" && format === "json" ? loadCatalogFilterOptions() : Promise.resolve(null),
    ]);

    if (format === "csv") return csvResponse(data.rows, `vandrouka-${resource}.csv`);
    return Response.json({
      resource,
      rows: data.rows,
      total: Number(total.rows[0]?.total ?? 0),
      page,
      limit,
      ...(catalogFilters ? { filterOptions: catalogFilters } : {}),
    });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
