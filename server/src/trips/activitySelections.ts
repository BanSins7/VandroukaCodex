import type { DbClient } from "../db.js";
import { AI_GUIDE_USER_ID } from "../constants/aiGuide.js";
import { isCoordInBelarus } from "../lib/geo.js";
import { uuid } from "../lib/ids.js";

export type ActivitySelectionSource = "manual" | "onboarding" | "alesya" | "import";
export type ActivitySelectionStatus = "planned" | "confirmed" | "completed" | "cancelled";

export class ActivitySelectionError extends Error {
  constructor(
    public readonly status: 400 | 402 | 404 | 409,
    public readonly code: string,
    message: string,
    public readonly current?: unknown
  ) {
    super(message);
  }
}

export type ActivitySelectionRow = {
  selection_id: string;
  trip_id: string;
  catalog_location_id: string;
  added_by: string | null;
  added_by_kind: "user" | "system" | "unknown";
  added_at: string;
  updated_by: string | null;
  updated_at: string;
  source: ActivitySelectionSource;
  status: ActivitySelectionStatus;
  day: number | null;
  start_time: string | null;
  assigned_membership_ids: string[];
  revision: number;
  position: number;
  lat: string;
  lng: string;
  name: string | null;
  description: string | null;
  estimated_time: string | null;
};

type CatalogSelectionRow = {
  id: string;
  lat: string;
  lng: string;
  name: string;
  description: string;
};

export function resolveActivityAttribution(actorUserId: string, source: ActivitySelectionSource) {
  return source === "alesya"
    ? { addedBy: AI_GUIDE_USER_ID, actorKind: "system" as const }
    : { addedBy: actorUserId, actorKind: "user" as const };
}

async function validateAssignedMemberships(
  client: DbClient,
  tripId: string,
  membershipIds: string[]
): Promise<string[]> {
  const unique = [...new Set(membershipIds)];
  if (unique.length === 0) return [];
  if (unique.length > 8) {
    throw new ActivitySelectionError(400, "ACTIVITY_ASSIGNEES_LIMIT", "At most eight participants can be assigned");
  }
  const rows = await client.query<{ membership_id: string }>(
    `SELECT membership_id FROM trip_members
     WHERE trip_id = $1 AND membership_id = ANY($2::text[])`,
    [tripId, unique]
  );
  if (rows.rows.length !== unique.length) {
    throw new ActivitySelectionError(400, "ACTIVITY_ASSIGNEE_INVALID", "Assigned participant is not an active trip member");
  }
  return unique;
}

async function loadCatalogRows(
  client: DbClient,
  ids: string[]
): Promise<Map<string, CatalogSelectionRow>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const result = await client.query<CatalogSelectionRow>(
    `SELECT id, lat, lng,
            COALESCE(NULLIF(name_ru, ''), NULLIF(name, ''), id) AS name,
            COALESCE(description, '') AS description
     FROM location_catalog
     WHERE id = ANY($1::text[])
       AND is_active = true
       AND content_status = 'published'`,
    [unique]
  );
  const rows = new Map(result.rows.map((row) => [row.id, row]));
  for (const id of unique) {
    const row = rows.get(id);
    if (!row) {
      throw new ActivitySelectionError(400, "ACTIVITY_CATALOG_INVALID", `Catalog location ${id} is not published`);
    }
    if (!isCoordInBelarus(Number(row.lat), Number(row.lng))) {
      throw new ActivitySelectionError(400, "ACTIVITY_OUTSIDE_BELARUS", `Catalog location ${id} is outside Belarus`);
    }
  }
  return rows;
}

async function appendAudit(
  client: DbClient,
  row: ActivitySelectionRow,
  actorUserId: string | null,
  actorKind: "user" | "system" | "unknown",
  eventType: "add" | "update" | "reorder" | "remove"
): Promise<void> {
  await client.query(
    `INSERT INTO trip_location_selection_audit (
       trip_id, selection_id, catalog_location_id, actor_user_id, actor_kind,
       event_type, revision, snapshot_json
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      row.trip_id,
      row.selection_id,
      row.catalog_location_id,
      actorUserId,
      actorKind,
      eventType,
      row.revision,
      JSON.stringify(row),
    ]
  );
}

async function lockTrip(client: DbClient, tripId: string): Promise<void> {
  const locked = await client.query("SELECT id FROM trips WHERE id = $1 FOR UPDATE", [tripId]);
  if (locked.rowCount !== 1) throw new ActivitySelectionError(404, "TRIP_NOT_FOUND", "Trip not found");
}

export async function listActivitySelectionsInTx(
  client: DbClient,
  tripId: string,
  lock = false
): Promise<ActivitySelectionRow[]> {
  const suffix = lock ? " FOR UPDATE OF tls" : "";
  const result = await client.query<ActivitySelectionRow>(
    `SELECT tls.selection_id, tls.trip_id::text, tls.catalog_location_id,
            tls.added_by::text, tls.added_by_kind, tls.added_at,
            tls.updated_by::text, tls.updated_at, tls.source, tls.status,
            tls.day, tls.start_time, tls.assigned_membership_ids,
            tls.revision, tls.position, tls.lat, tls.lng, tls.name,
            tls.description, tls.estimated_time
     FROM trip_location_selections tls
     WHERE tls.trip_id = $1
     ORDER BY tls.position ASC, tls.selection_id ASC${suffix}`,
    [tripId]
  );
  return result.rows;
}

export async function applyActivitySelectionDiffInTx(
  client: DbClient,
  input: {
    tripId: string;
    actorUserId: string;
    source: ActivitySelectionSource;
    orderedCatalogIds: string[];
    maxSelections?: number | null;
  }
): Promise<{ changed: boolean; rows: ActivitySelectionRow[] }> {
  const ids = [...new Set(input.orderedCatalogIds)];
  if (ids.length > 80) {
    throw new ActivitySelectionError(400, "ACTIVITY_SELECTION_LIMIT", "At most 80 activities are allowed");
  }
  if (typeof input.maxSelections === "number" && ids.length > input.maxSelections) {
    throw new ActivitySelectionError(
      402,
      "ROUTE_POINT_LIMIT",
      `The free plan allows up to ${input.maxSelections} route points`
    );
  }
  await lockTrip(client, input.tripId);
  const catalog = await loadCatalogRows(client, ids);
  const existing = await listActivitySelectionsInTx(client, input.tripId, true);
  const existingByCatalog = new Map(existing.map((row) => [row.catalog_location_id, row]));
  const desired = new Set(ids);
  let changed = false;

  for (const row of existing) {
    if (desired.has(row.catalog_location_id)) continue;
    await appendAudit(client, row, input.actorUserId, "user", "remove");
    await client.query(
      "DELETE FROM trip_location_selections WHERE trip_id = $1 AND selection_id = $2",
      [input.tripId, row.selection_id]
    );
    changed = true;
  }

  const attribution = resolveActivityAttribution(input.actorUserId, input.source);
  for (const [position, catalogId] of ids.entries()) {
    const retained = existingByCatalog.get(catalogId);
    if (retained) {
      if (retained.position !== position) {
        const updated = await client.query<ActivitySelectionRow>(
          `UPDATE trip_location_selections
           SET position = $1, updated_by = $2, updated_at = now(), revision = revision + 1
           WHERE trip_id = $3 AND selection_id = $4
           RETURNING selection_id, trip_id::text, catalog_location_id, added_by::text,
                     added_by_kind, added_at, updated_by::text, updated_at, source,
                     status, day, start_time, assigned_membership_ids, revision,
                     position, lat, lng, name, description, estimated_time`,
          [position, input.actorUserId, input.tripId, retained.selection_id]
        );
        await appendAudit(client, updated.rows[0]!, input.actorUserId, "user", "reorder");
        changed = true;
      }
      continue;
    }

    const place = catalog.get(catalogId)!;
    const inserted = await client.query<ActivitySelectionRow>(
      `INSERT INTO trip_location_selections (
         trip_id, catalog_location_id, selection_id, added_by, added_by_kind,
         added_at, updated_by, updated_at, source, status, revision, position,
         lat, lng, name, description
       ) VALUES ($1, $2, $3, $4, $5, now(), $6, now(), $7, 'planned', 1, $8, $9, $10, $11, $12)
       RETURNING selection_id, trip_id::text, catalog_location_id, added_by::text,
                 added_by_kind, added_at, updated_by::text, updated_at, source,
                 status, day, start_time, assigned_membership_ids, revision,
                 position, lat, lng, name, description, estimated_time`,
      [
        input.tripId,
        catalogId,
        uuid(),
        attribution.addedBy,
        attribution.actorKind,
        input.actorUserId,
        input.source,
        position,
        place.lat,
        place.lng,
        place.name,
        place.description,
      ]
    );
    await appendAudit(client, inserted.rows[0]!, attribution.addedBy, attribution.actorKind, "add");
    changed = true;
  }

  return { changed, rows: await listActivitySelectionsInTx(client, input.tripId) };
}

export async function addActivitySelectionInTx(
  client: DbClient,
  input: {
    tripId: string;
    catalogLocationId: string;
    actorUserId: string;
    source: ActivitySelectionSource;
    assignedMembershipIds?: string[];
    maxSelections?: number | null;
  }
): Promise<ActivitySelectionRow> {
  await lockTrip(client, input.tripId);
  const existing = await listActivitySelectionsInTx(client, input.tripId, true);
  if (typeof input.maxSelections === "number" && existing.length >= input.maxSelections) {
    throw new ActivitySelectionError(
      402,
      "ROUTE_POINT_LIMIT",
      `The free plan allows up to ${input.maxSelections} route points`,
      existing
    );
  }
  if (existing.some((row) => row.catalog_location_id === input.catalogLocationId)) {
    throw new ActivitySelectionError(409, "ACTIVITY_DUPLICATE", "Activity is already selected");
  }
  const catalog = await loadCatalogRows(client, [input.catalogLocationId]);
  const place = catalog.get(input.catalogLocationId)!;
  const assignments = await validateAssignedMemberships(
    client,
    input.tripId,
    input.assignedMembershipIds ?? []
  );
  const attribution = resolveActivityAttribution(input.actorUserId, input.source);
  const inserted = await client.query<ActivitySelectionRow>(
    `INSERT INTO trip_location_selections (
       trip_id, catalog_location_id, selection_id, added_by, added_by_kind,
       added_at, updated_by, updated_at, source, status, revision, position,
       assigned_membership_ids, lat, lng, name, description
     ) VALUES ($1, $2, $3, $4, $5, now(), $6, now(), $7, 'planned', 1, $8, $9, $10, $11, $12, $13)
     RETURNING selection_id, trip_id::text, catalog_location_id, added_by::text,
               added_by_kind, added_at, updated_by::text, updated_at, source,
               status, day, start_time, assigned_membership_ids, revision,
               position, lat, lng, name, description, estimated_time`,
    [
      input.tripId,
      input.catalogLocationId,
      uuid(),
      attribution.addedBy,
      attribution.actorKind,
      input.actorUserId,
      input.source,
      existing.length,
      assignments,
      place.lat,
      place.lng,
      place.name,
      place.description,
    ]
  );
  const row = inserted.rows[0]!;
  await appendAudit(client, row, attribution.addedBy, attribution.actorKind, "add");
  return row;
}

export async function updateActivitySelectionInTx(
  client: DbClient,
  input: {
    tripId: string;
    selectionId: string;
    actorUserId: string;
    revision: number;
    status?: ActivitySelectionStatus;
    day?: number | null;
    startTime?: string | null;
    assignedMembershipIds?: string[];
  }
): Promise<ActivitySelectionRow> {
  await lockTrip(client, input.tripId);
  const current = (await listActivitySelectionsInTx(client, input.tripId, true)).find(
    (row) => row.selection_id === input.selectionId
  );
  if (!current) throw new ActivitySelectionError(404, "ACTIVITY_NOT_FOUND", "Activity selection not found");
  if (current.revision !== input.revision) {
    throw new ActivitySelectionError(409, "ACTIVITY_REVISION_CONFLICT", "Activity selection changed", current);
  }
  const assignments = input.assignedMembershipIds === undefined
    ? current.assigned_membership_ids
    : await validateAssignedMemberships(client, input.tripId, input.assignedMembershipIds);
  const result = await client.query<ActivitySelectionRow>(
    `UPDATE trip_location_selections
     SET status = COALESCE($1, status),
         day = CASE WHEN $2::boolean THEN $3 ELSE day END,
         start_time = CASE WHEN $4::boolean THEN $5 ELSE start_time END,
         assigned_membership_ids = $6,
         updated_by = $7,
         updated_at = now(),
         revision = revision + 1
     WHERE trip_id = $8 AND selection_id = $9 AND revision = $10
     RETURNING selection_id, trip_id::text, catalog_location_id, added_by::text,
               added_by_kind, added_at, updated_by::text, updated_at, source,
               status, day, start_time, assigned_membership_ids, revision,
               position, lat, lng, name, description, estimated_time`,
    [
      input.status ?? null,
      input.day !== undefined,
      input.day ?? null,
      input.startTime !== undefined,
      input.startTime ?? null,
      assignments,
      input.actorUserId,
      input.tripId,
      input.selectionId,
      input.revision,
    ]
  );
  const updated = result.rows[0];
  if (!updated) throw new ActivitySelectionError(409, "ACTIVITY_REVISION_CONFLICT", "Activity selection changed", current);
  await appendAudit(client, updated, input.actorUserId, "user", "update");
  return updated;
}

export async function removeActivitySelectionInTx(
  client: DbClient,
  input: { tripId: string; selectionId: string; actorUserId: string; revision: number }
): Promise<void> {
  await lockTrip(client, input.tripId);
  const current = (await listActivitySelectionsInTx(client, input.tripId, true)).find(
    (row) => row.selection_id === input.selectionId
  );
  if (!current) throw new ActivitySelectionError(404, "ACTIVITY_NOT_FOUND", "Activity selection not found");
  if (current.revision !== input.revision) {
    throw new ActivitySelectionError(409, "ACTIVITY_REVISION_CONFLICT", "Activity selection changed", current);
  }
  await appendAudit(client, current, input.actorUserId, "user", "remove");
  await client.query(
    "DELETE FROM trip_location_selections WHERE trip_id = $1 AND selection_id = $2 AND revision = $3",
    [input.tripId, input.selectionId, input.revision]
  );
}
