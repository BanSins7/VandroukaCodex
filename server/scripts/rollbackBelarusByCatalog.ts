import "../src/env.js";
import { query, queryOne, withTransaction, type DbClient } from "../src/db.js";

const SNAPSHOT_COLUMNS = `id,name,name_ru,name_en,city,region,category,source_category,source_tags,
  theme_tags,aliases,protected_area_tags,unesco_status,alesya_enabled,taxonomy_verified_at,catalog_version,
  rag_status,rag_indexed_at,lat,lng,content_status,is_active,source_reference`;
const MUTATED_FIELDS = [
  "theme_tags", "aliases", "protected_area_tags", "unesco_status", "alesya_enabled",
  "taxonomy_verified_at", "catalog_version", "rag_status", "rag_indexed_at",
] as const;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
  }
  const encoded = JSON.stringify(value instanceof Date ? value.toISOString() : value);
  return encoded ?? "null";
}

function fieldsMatch(current: Record<string, unknown>, expected: Record<string, unknown>, fields: readonly string[]): boolean {
  return fields.every((field) => canonicalJson(current[field] ?? null) === canonicalJson(expected[field] ?? null));
}

async function snapshotById(client: DbClient, catalogId: string): Promise<Record<string, unknown> | null> {
  const result = await client.query<Record<string, unknown>>(
    `SELECT ${SNAPSHOT_COLUMNS} FROM public.location_catalog WHERE id=$1 FOR UPDATE`,
    [catalogId],
  );
  return result.rows[0] ?? null;
}

const requestedRun = process.argv.find((arg) => arg.startsWith("--run="))?.slice("--run=".length).trim();
const run = requestedRun
  ? await queryOne<{ run_id: string; status: string }>(
      `SELECT run_id,status FROM public.location_catalog_import_runs WHERE run_id=$1 AND source_name='belarus-by-registry'`, [requestedRun],
    )
  : await queryOne<{ run_id: string; status: string }>(
      `SELECT run_id,status FROM public.location_catalog_import_runs
       WHERE source_name='belarus-by-registry' AND status='completed' ORDER BY completed_at DESC NULLS LAST,started_at DESC LIMIT 1`,
    );

if (!run) throw new Error("No completed Belarus.by import run found");
if (run.status === "rolled-back") throw new Error(`Import run ${run.run_id} is already rolled back`);

const changes = await query<{
  id: number;
  catalog_id: string;
  action: string;
  before_json: Record<string, unknown> | null;
  after_json: Record<string, unknown> | null;
}>(
  `SELECT id,catalog_id,action,before_json,after_json
   FROM public.location_catalog_change_history WHERE run_id=$1 ORDER BY id DESC`,
  [run.run_id],
);

let restored = 0;
let removedDraftCreates = 0;
const conflicts: Array<{ catalogId: string; action: string; reason: string }> = [];

await withTransaction(async (client) => {
  for (const change of changes) {
    const current = await snapshotById(client, change.catalog_id);
    if (change.action === "create") {
      if (!current) continue;
      if (!change.after_json || canonicalJson(current) !== canonicalJson(change.after_json)) {
        conflicts.push({ catalogId: change.catalog_id, action: change.action, reason: "created draft was edited after import" });
        continue;
      }
      const result = await client.query(
        `DELETE FROM public.location_catalog
         WHERE id=$1 AND source_reference LIKE 'belarus-by-registry:%' AND content_status='draft' AND is_active=false`,
        [change.catalog_id],
      );
      if ((result.rowCount ?? 0) > 0) removedDraftCreates += 1;
      else conflicts.push({ catalogId: change.catalog_id, action: change.action, reason: "created row is no longer an untouched inactive draft" });
      continue;
    }

    const before = change.before_json;
    const after = change.after_json;
    if (!before || !after || !current) continue;
    if (!fieldsMatch(current, after, MUTATED_FIELDS)) {
      conflicts.push({ catalogId: change.catalog_id, action: change.action, reason: "taxonomy fields were edited after import" });
      continue;
    }
    await client.query(
      `UPDATE public.location_catalog SET
         theme_tags=$2::text[],aliases=$3::text[],protected_area_tags=$4::text[],unesco_status=$5,
         alesya_enabled=$6,taxonomy_verified_at=$7,catalog_version=$8,rag_status=$9,rag_indexed_at=$10
       WHERE id=$1`,
      [
        change.catalog_id,
        Array.isArray(before.theme_tags) ? before.theme_tags : [],
        Array.isArray(before.aliases) ? before.aliases : [],
        Array.isArray(before.protected_area_tags) ? before.protected_area_tags : [],
        before.unesco_status ?? null,
        before.alesya_enabled ?? true,
        before.taxonomy_verified_at ?? null,
        before.catalog_version ?? 2,
        before.rag_status ?? null,
        before.rag_indexed_at ?? null,
      ],
    );
    restored += 1;
  }

  const conflictIds = conflicts.map((item) => item.catalogId);
  if (conflictIds.length) {
    await client.query(
      `DELETE FROM public.location_catalog_sources
       WHERE import_run_id=$1 AND NOT (catalog_id = ANY($2::text[]))`,
      [run.run_id, conflictIds],
    );
  } else {
    await client.query(`DELETE FROM public.location_catalog_sources WHERE import_run_id=$1`, [run.run_id]);
  }

  await client.query(
    `UPDATE public.location_catalog_import_runs
     SET status=$2,rolled_back_at=CASE WHEN $2='rolled-back' THEN now() ELSE rolled_back_at END,
         metadata_json=metadata_json || $3::jsonb
     WHERE run_id=$1`,
    [
      run.run_id,
      conflicts.length ? "rollback-conflict" : "rolled-back",
      JSON.stringify({ rollbackRestored: restored, rollbackRemovedDraftCreates: removedDraftCreates, rollbackConflicts: conflicts }),
    ],
  );
});

console.log(JSON.stringify({ runId: run.run_id, restored, removedDraftCreates, conflicts }, null, 2));
if (conflicts.length) {
  console.warn(`[belarus-by] rollback kept ${conflicts.length} post-import edits; review conflicts manually`);
  process.exitCode = 2;
}
