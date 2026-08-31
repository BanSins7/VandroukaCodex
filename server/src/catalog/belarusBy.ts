import { createHash, randomUUID } from "node:crypto";
import { query, withTransaction, type DbClient } from "../db.js";
import { isBelarusCoordinate, normalizeCatalogThemeTags, normalizeProtectedAreaTags } from "./contracts.js";
import { BELARUS_BY_CATALOG_REGISTRY, type BelarusByCatalogEntry } from "./belarusByRegistry.js";

export type BelarusByImportOptions = {
  dryRun?: boolean;
  fetchSources?: boolean;
  limit?: number;
  maxAutoUpdates?: number;
  maxAutoCreates?: number;
  allowLargeChange?: boolean;
};

type MatchConfidence = "reviewed-id" | "exact-name" | "exact-alias" | "exact-city";
type PlannedAction = "match" | "create" | "update";

type ReviewItem = {
  key: string;
  reason: string;
  candidates?: string[];
};

type ReportChange = {
  key: string;
  catalogId: string;
  action: PlannedAction;
  themes: string[];
  confidence?: MatchConfidence | "verified-draft-create";
  evidence?: string;
};

export type BelarusByImportReport = {
  mode: "dry-run" | "apply";
  runId: string | null;
  scanned: number;
  matched: number;
  unchanged: number;
  plannedUpdates: number;
  plannedCreates: number;
  created: number;
  updated: number;
  sourcesPlanned: number;
  sourcesUpserted: number;
  needsReview: ReviewItem[];
  sourceChecks: Array<{ url: string; checked: boolean; ok?: boolean; status?: number; hash?: string; error?: string }>;
  changes: ReportChange[];
  safety: {
    maxAutoUpdates: number;
    maxAutoCreates: number;
    allowLargeChange: boolean;
    blocked: boolean;
    reasons: string[];
  };
};

type ExistingRow = {
  id: string;
  name: string;
  name_ru: string | null;
  name_en: string | null;
  description: string | null;
  description_ru: string | null;
  city: string | null;
  region: string | null;
  address: string | null;
  category: string;
  source_category: string | null;
  source_tags: string[] | null;
  theme_tags: string[] | null;
  aliases: string[] | null;
  protected_area_tags: string[] | null;
  unesco_status: string | null;
  alesya_enabled: boolean;
  taxonomy_verified_at: Date | string | null;
  catalog_version: number;
  rag_status: string | null;
  rag_indexed_at: Date | string | null;
  lat: number | string;
  lng: number | string;
  content_status: string;
  is_active: boolean;
  source_reference: string | null;
};

type SourceCheck = { ok: boolean; status?: number; hash?: string; fetchedAt?: Date; error?: string };

type MatchResult =
  | { kind: "matched"; row: ExistingRow; confidence: MatchConfidence; evidence: string }
  | { kind: "none" }
  | { kind: "review"; reason: string; candidates: string[] };

type PlannedUpdate = {
  entry: BelarusByCatalogEntry;
  row: ExistingRow;
  themeTags: string[];
  aliases: string[];
  protectedTags: string[];
  unescoStatus: string | null;
  alesyaEnabled: boolean;
  confidence: MatchConfidence;
  evidence: string;
  repairGeography: boolean;
};

type PlannedCreate = {
  entry: BelarusByCatalogEntry;
  id: string;
  themeTags: string[];
  protectedTags: string[];
};

const SNAPSHOT_COLUMNS = `id,name,name_ru,name_en,description,description_ru,city,region,address,category,source_category,source_tags,
  theme_tags,aliases,protected_area_tags,unesco_status,alesya_enabled,taxonomy_verified_at,catalog_version,
  rag_status,rag_indexed_at,lat,lng,content_status,is_active,source_reference`;
const MAX_COORDINATE_MATCH_DISTANCE_KM = 25;
const STRICT_NEARBY_CREATE_GUARD_KM = 1;

function normalizeName(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unionStrings(...groups: Array<readonly string[] | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const group of groups) {
    for (const raw of group ?? []) {
      const value = raw.trim();
      if (!value) continue;
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(value);
    }
  }
  return result;
}

function arraysEqual(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

function buildIndex(rows: ExistingRow[]): Map<string, ExistingRow[]> {
  const index = new Map<string, ExistingRow[]>();
  for (const row of rows) {
    for (const value of [row.name, row.name_ru, row.name_en, ...(row.aliases ?? [])]) {
      const key = normalizeName(value);
      if (!key) continue;
      const list = index.get(key) ?? [];
      if (!list.some((candidate) => candidate.id === row.id)) list.push(row);
      index.set(key, list);
    }
  }
  return index;
}

function regionCompatible(entry: BelarusByCatalogEntry, row: ExistingRow): boolean {
  if (!entry.region || !row.region) return true;
  const expected = normalizeName(entry.region).replace(/ область$/, "");
  const actual = normalizeName(row.region).replace(/ область$/, "");
  return actual.includes(expected) || expected.includes(actual);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (value: number) => value * Math.PI / 180;
  const earthKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function locationConflict(entry: BelarusByCatalogEntry, row: ExistingRow): string | null {
  if (entry.city && row.city && normalizeName(entry.city) !== normalizeName(row.city)) {
    return `exact name/alias matched ${row.id}, but city conflicts (${row.city} vs ${entry.city})`;
  }
  if (!regionCompatible(entry, row)) {
    return `exact name/alias matched ${row.id}, but region conflicts (${row.region ?? "unknown"} vs ${entry.region})`;
  }
  if (entry.coordinates) {
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && isBelarusCoordinate(lat, lng)) {
      const distance = haversineKm(lat, lng, entry.coordinates[0], entry.coordinates[1]);
      if (distance > MAX_COORDINATE_MATCH_DISTANCE_KM) {
        return `exact name/alias matched ${row.id}, but coordinates are ${distance.toFixed(1)} km apart`;
      }
    }
  }
  return null;
}

function chooseMatch(
  entry: BelarusByCatalogEntry,
  index: Map<string, ExistingRow[]>,
  rowsById: Map<string, ExistingRow>,
): MatchResult {
  const canonicalKey = normalizeName(entry.name);
  const aliasKeys = new Set(entry.aliases.map(normalizeName).filter(Boolean));
  const candidateMap = new Map<string, { row: ExistingRow; canonical: boolean; aliases: string[] }>();

  for (const key of [canonicalKey, ...aliasKeys]) {
    if (!key) continue;
    for (const row of index.get(key) ?? []) {
      const existing = candidateMap.get(row.id) ?? { row, canonical: false, aliases: [] };
      if (key === canonicalKey) existing.canonical = true;
      else if (!existing.aliases.includes(key)) existing.aliases.push(key);
      candidateMap.set(row.id, existing);
    }
  }

  // Curator-reviewed distinct IDs are known separate physical identities.
  // They must not become exact-name/alias identity candidates for this entry.
  // The same field is also honored by the nearby create guard below.
  const reviewedDistinctIds = new Set(entry.nearbyDistinctCatalogIds ?? []);

  const candidates = [...candidateMap.values()].filter(
    ({ row }) =>
      !reviewedDistinctIds.has(row.id) &&
      regionCompatible(entry, row),
  );

  // Some legacy datasets contain duplicate display names or renamed canonical rows.
  // A reviewed ID mapping is stronger than name matching, but it is deliberately
  // registry-local and still checked against region/coordinates before use.
  if (entry.preferredCatalogIds?.length) {
    const presentPreferred = entry.preferredCatalogIds
      .map((id) => rowsById.get(id))
      .filter((row): row is ExistingRow => Boolean(row));

    for (const row of presentPreferred) {
      const conflict = locationConflict(entry, row);
      if (!conflict) {
        return {
          kind: "matched",
          row,
          confidence: "reviewed-id",
          evidence: `explicit reviewed canonical id ${row.id}`,
        };
      }

      // The reviewed canonical ID is authoritative for identity. When the registry
      // also contains complete verified geography, allow the importer to repair
      // a known legacy row instead of forcing a duplicate or permanent review.
      if (entry.city && entry.region && entry.coordinates && isBelarusCoordinate(entry.coordinates[0], entry.coordinates[1])) {
        return {
          kind: "matched",
          row,
          confidence: "reviewed-id",
          evidence: `explicit reviewed canonical id ${row.id}; curated geography repairs legacy conflict: ${conflict}`,
        };
      }
    }

    if (presentPreferred.length) {
      return {
        kind: "review",
        reason: "reviewed canonical id exists but its location evidence conflicts and the curated entry has no complete repair geography",
        candidates: presentPreferred.map((row) => row.id),
      };
    }

    if (candidates.length) {
      return {
        kind: "review",
        reason: "reviewed canonical id is absent; exact candidates outside the reviewed id set require manual confirmation",
        candidates: candidates.map(({ row }) => row.id),
      };
    }

    return { kind: "none" };
  }

  if (!candidates.length) return { kind: "none" };

  if (candidates.length > 1 && entry.city) {
    const cityKey = normalizeName(entry.city);
    const cityMatches = candidates.filter(({ row }) => normalizeName(row.city) === cityKey);
    if (cityMatches.length === 1) {
      const selected = cityMatches[0]!;
      const conflict = locationConflict(entry, selected.row);
      if (conflict) return { kind: "review", reason: conflict, candidates: [selected.row.id] };
      return {
        kind: "matched",
        row: selected.row,
        confidence: "exact-city",
        evidence: `exact curated name/alias plus city ${entry.city}`,
      };
    }
  }

  if (candidates.length !== 1) {
    return {
      kind: "review",
      reason: "multiple exact canonical candidates remain; automatic fuzzy/proximity selection is disabled",
      candidates: candidates.map(({ row }) => row.id),
    };
  }

  const selected = candidates[0]!;
  const conflict = locationConflict(entry, selected.row);
  if (conflict) return { kind: "review", reason: conflict, candidates: [selected.row.id] };
  return {
    kind: "matched",
    row: selected.row,
    confidence: selected.canonical ? "exact-name" : "exact-alias",
    evidence: selected.canonical ? "exact normalized curated name" : "exact normalized curated alias",
  };
}

function nearbyCreateBlockers(entry: BelarusByCatalogEntry, rows: ExistingRow[]): string[] {
  if (!entry.coordinates) return [];
  const allowedDistinct = new Set(entry.nearbyDistinctCatalogIds ?? []);
  const [expectedLat, expectedLng] = entry.coordinates;
  return rows
    .filter((row) => {
      if (allowedDistinct.has(row.id)) return false;
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isBelarusCoordinate(lat, lng)) return false;
      return haversineKm(lat, lng, expectedLat, expectedLng) <= STRICT_NEARBY_CREATE_GUARD_KM;
    })
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((row) => row.id);
}

async function checkSource(url: string): Promise<SourceCheck> {
  try {
    const response = await fetch(url, {
      headers: { "user-agent": "BELTRIP-Catalog/2.0 (+https://beltripplanner.com)" },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    const text = await response.text();
    return {
      ok: true,
      status: response.status,
      hash: createHash("sha256").update(text).digest("hex"),
      fetchedAt: new Date(),
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function newCatalogId(entry: BelarusByCatalogEntry): string {
  return `official-${entry.key}`.replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-");
}

async function insertSourceIfMissing(
  client: DbClient,
  catalogId: string,
  source: BelarusByCatalogEntry["sources"][number],
  check: SourceCheck | undefined,
  runId: string,
  registryKey: string,
): Promise<boolean> {
  const result = await client.query(
    `INSERT INTO public.location_catalog_sources AS existing (
       catalog_id, source_name, source_url, source_type, fetched_at, verified_at,
       content_hash, is_primary, metadata_json, import_run_id, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,now())
     ON CONFLICT (catalog_id, source_url) DO UPDATE SET
       source_name=EXCLUDED.source_name,
       source_type=EXCLUDED.source_type,
       fetched_at=COALESCE(EXCLUDED.fetched_at, existing.fetched_at),
       verified_at=COALESCE(EXCLUDED.verified_at, existing.verified_at),
       content_hash=COALESCE(EXCLUDED.content_hash, existing.content_hash),
       is_primary=EXCLUDED.is_primary,
       metadata_json=COALESCE(existing.metadata_json,'{}'::jsonb) || EXCLUDED.metadata_json,
       import_run_id=EXCLUDED.import_run_id,
       updated_at=now()`,
    [
      catalogId,
      source.name,
      source.url,
      source.type,
      check?.fetchedAt ?? null,
      check?.ok ? check.fetchedAt ?? new Date() : null,
      check?.hash ?? null,
      Boolean(source.primary),
      JSON.stringify({
        sourceRegistry: "belarus-by-v2",
        registryKey,
        reachable: check?.ok ?? null,
        httpStatus: check?.status ?? null,
      }),
      runId,
    ],
  );
  return (result.rowCount ?? 0) > 0;
}

async function snapshotById(client: DbClient, catalogId: string, lock = false): Promise<ExistingRow | null> {
  const result = await client.query<ExistingRow>(
    `SELECT ${SNAPSHOT_COLUMNS} FROM public.location_catalog WHERE id=$1${lock ? " FOR UPDATE" : ""}`,
    [catalogId],
  );
  return result.rows[0] ?? null;
}

async function recordChange(
  client: DbClient,
  runId: string,
  catalogId: string,
  action: "create" | "update",
  before: ExistingRow | null,
  after: ExistingRow,
): Promise<void> {
  await client.query(
    `INSERT INTO public.location_catalog_change_history (run_id,catalog_id,action,before_json,after_json)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)`,
    [runId, catalogId, action, before ? JSON.stringify(before) : null, JSON.stringify(after)],
  );
}

function canCreateDraft(entry: BelarusByCatalogEntry): string | null {
  if (entry.publishIfNew === false) return "registry explicitly requires review before creating a new canonical row";
  if (!entry.coordinates || !entry.description || !entry.city || !entry.region || !entry.address) {
    return "no unique canonical match and no complete verified draft-creation payload (coordinates, locality, address and description are required)";
  }
  if (!isBelarusCoordinate(entry.coordinates[0], entry.coordinates[1])) {
    return "verified coordinates are outside Belarus bounds";
  }
  return null;
}

export async function importBelarusByCatalog(options: BelarusByImportOptions = {}): Promise<BelarusByImportReport> {
  const dryRun = options.dryRun !== false;
  const fetchSources = options.fetchSources !== false;
  const registry = BELARUS_BY_CATALOG_REGISTRY.slice(0, Math.max(1, options.limit ?? BELARUS_BY_CATALOG_REGISTRY.length));
  const rows = await query<ExistingRow>(`SELECT ${SNAPSHOT_COLUMNS} FROM public.location_catalog`);
  const index = buildIndex(rows);
  const rowsById = new Map(rows.map((row) => [row.id, row] as const));
  const rowIds = new Set(rowsById.keys());
  const sourceUrls = [...new Set(registry.flatMap((entry) => entry.sources.map((source) => source.url)))];
  const checks = new Map<string, SourceCheck>();
  if (fetchSources) {
    for (const url of sourceUrls) checks.set(url, await checkSource(url));
  }

  const maxAutoUpdates = Math.max(1, options.maxAutoUpdates ?? Math.min(100, registry.length));
  const maxAutoCreates = Math.max(1, options.maxAutoCreates ?? Math.min(25, registry.length));
  const allowLargeChange = Boolean(options.allowLargeChange);
  const plannedUpdates: PlannedUpdate[] = [];
  const plannedCreates: PlannedCreate[] = [];
  const needsReview: ReviewItem[] = [];
  const changes: ReportChange[] = [];
  let matched = 0;
  let unchanged = 0;
  let sourcesPlanned = 0;

  for (const entry of registry) {
    const match = chooseMatch(entry, index, rowsById);
    if (match.kind === "review") {
      needsReview.push({ key: entry.key, reason: match.reason, candidates: match.candidates });
      continue;
    }

    if (match.kind === "matched") {
      matched += 1;
      const row = match.row;
      const themeTags = normalizeCatalogThemeTags(unionStrings(row.theme_tags, entry.themeTags));
      const aliases = unionStrings(row.aliases, entry.aliases, normalizeName(row.name) === normalizeName(entry.name) ? [] : [entry.name]);
      const protectedTags = normalizeProtectedAreaTags(unionStrings(row.protected_area_tags, entry.protectedAreaTags));
      const unescoStatus = entry.unescoStatus ?? row.unesco_status;
      const alesyaEnabled = entry.alesyaEnabled ?? row.alesya_enabled;
      const repairGeography = match.confidence === "reviewed-id" &&
        Boolean(entry.city && entry.region && entry.coordinates) &&
        (
          normalizeName(row.city) !== normalizeName(entry.city) ||
          !regionCompatible(entry, row) ||
          !Number.isFinite(Number(row.lat)) ||
          !Number.isFinite(Number(row.lng)) ||
          !isBelarusCoordinate(Number(row.lat), Number(row.lng)) ||
          haversineKm(Number(row.lat), Number(row.lng), entry.coordinates![0], entry.coordinates![1]) > 0.25 ||
          (entry.address != null && normalizeName(row.address) !== normalizeName(entry.address))
        );
      const enrichAddress = Boolean(entry.address?.trim()) && !row.address?.trim();
      const enrichDescription = Boolean(entry.description?.trim()) && !row.description?.trim();
      const changed = !arraysEqual(themeTags, normalizeCatalogThemeTags(row.theme_tags)) ||
        !arraysEqual(aliases, row.aliases) ||
        !arraysEqual(protectedTags, normalizeProtectedAreaTags(row.protected_area_tags)) ||
        unescoStatus !== row.unesco_status || alesyaEnabled !== row.alesya_enabled ||
        repairGeography || enrichAddress || enrichDescription;

      changes.push({
        key: entry.key,
        catalogId: row.id,
        action: changed ? "update" : "match",
        themes: themeTags,
        confidence: match.confidence,
        evidence: match.evidence,
      });
      sourcesPlanned += entry.sources.length;
      if (changed) {
        plannedUpdates.push({
          entry,
          row,
          themeTags,
          aliases,
          protectedTags,
          unescoStatus: unescoStatus ?? null,
          alesyaEnabled,
          confidence: match.confidence,
          evidence: match.evidence,
          repairGeography,
        });
      } else {
        unchanged += 1;
      }
      continue;
    }

    const creationProblem = canCreateDraft(entry);
    if (creationProblem) {
      needsReview.push({ key: entry.key, reason: creationProblem });
      continue;
    }

    const nearby = entry.allowNearbyCreate
      ? []
      : nearbyCreateBlockers(entry, rows);

    if (nearby.length) {
      needsReview.push({
        key: entry.key,
        reason: `canonical rows already exist within ${STRICT_NEARBY_CREATE_GUARD_KM.toFixed(1)} km; proximity is a create blocker only and never an automatic match`,
        candidates: nearby,
      });
      continue;
    }

    const id = newCatalogId(entry);
    if (rowIds.has(id)) {
      needsReview.push({ key: entry.key, reason: `generated catalog id ${id} already exists but did not match the curated identity`, candidates: [id] });
      continue;
    }
    if (plannedCreates.some((candidate) => candidate.id === id)) {
      needsReview.push({ key: entry.key, reason: `duplicate generated catalog id ${id} inside the curated registry` });
      continue;
    }

    const themeTags = normalizeCatalogThemeTags(entry.themeTags);
    const protectedTags = normalizeProtectedAreaTags(entry.protectedAreaTags);
    plannedCreates.push({ entry, id, themeTags, protectedTags });
    changes.push({
      key: entry.key,
      catalogId: id,
      action: "create",
      themes: themeTags,
      confidence: "verified-draft-create",
      evidence: "curated registry has Belarus coordinates, locality, region and BELTRIP description",
    });
    sourcesPlanned += entry.sources.length;
  }

  const hardSafetyReasons: string[] = [];
  const overrideableSafetyReasons: string[] = [];
  if (plannedUpdates.length > registry.length) {
    hardSafetyReasons.push(`planned updates ${plannedUpdates.length} exceed curated registry size ${registry.length}`);
  }
  if (plannedCreates.length > registry.length) {
    hardSafetyReasons.push(`planned creates ${plannedCreates.length} exceed curated registry size ${registry.length}`);
  }
  if (plannedUpdates.length > maxAutoUpdates) {
    overrideableSafetyReasons.push(`planned updates ${plannedUpdates.length} exceed safety limit ${maxAutoUpdates}`);
  }
  if (plannedCreates.length > maxAutoCreates) {
    overrideableSafetyReasons.push(`planned creates ${plannedCreates.length} exceed safety limit ${maxAutoCreates}`);
  }
  const safetyReasons = [...hardSafetyReasons, ...overrideableSafetyReasons];
  const blocked = hardSafetyReasons.length > 0 || (overrideableSafetyReasons.length > 0 && !allowLargeChange);

  const report: BelarusByImportReport = {
    mode: dryRun ? "dry-run" : "apply",
    runId: null,
    scanned: registry.length,
    matched,
    unchanged,
    plannedUpdates: plannedUpdates.length,
    plannedCreates: plannedCreates.length,
    created: 0,
    updated: 0,
    sourcesPlanned,
    sourcesUpserted: 0,
    needsReview,
    sourceChecks: sourceUrls.map((url) => {
      const check = checks.get(url);
      return check
        ? { url, checked: true, ok: check.ok, status: check.status, hash: check.hash, error: check.error }
        : { url, checked: false };
    }),
    changes,
    safety: { maxAutoUpdates, maxAutoCreates, allowLargeChange, blocked, reasons: safetyReasons },
  };

  if (dryRun) return report;
  if (blocked) {
    throw new Error(`Belarus.by import safety gate blocked all writes: ${safetyReasons.join("; ")}. Re-run dry-run and review the plan first.`);
  }

  const runId = randomUUID();
  report.runId = runId;

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO public.location_catalog_import_runs (run_id,source_name,metadata_json)
       VALUES ($1,'belarus-by-registry',$2::jsonb)`,
      [
        runId,
        JSON.stringify({
          registryVersion: 2,
          entries: registry.length,
          fetchSources,
          plannedUpdates: plannedUpdates.length,
          plannedCreates: plannedCreates.length,
          needsReview: needsReview.length,
        }),
      ],
    );

    for (const planned of plannedUpdates) {
      const before = await snapshotById(client, planned.row.id, true);
      if (!before) throw new Error(`Catalog row ${planned.row.id} disappeared after planning; transaction aborted`);

      await client.query(
        `UPDATE public.location_catalog SET
           theme_tags=$2::text[], aliases=$3::text[], protected_area_tags=$4::text[],
           unesco_status=$5, alesya_enabled=$6, taxonomy_verified_at=now(), catalog_version=2,
           city=CASE WHEN $7 THEN $8 ELSE city END,
           region=CASE WHEN $7 THEN $9 ELSE region END,
           lat=CASE WHEN $7 THEN $10 ELSE lat END,
           lng=CASE WHEN $7 THEN $11 ELSE lng END,
           address=CASE
             WHEN $12::text IS NOT NULL AND ($7 OR address IS NULL OR btrim(address)='') THEN $12
             ELSE address
           END,
           description=CASE
             WHEN $13::text IS NOT NULL AND (description IS NULL OR btrim(description)='') THEN $13
             ELSE description
           END,
           description_ru=CASE
             WHEN $13::text IS NOT NULL AND (description_ru IS NULL OR btrim(description_ru)='') THEN $13
             ELSE description_ru
           END,
           geocoding_source=CASE WHEN $7 THEN 'official-registry-reviewed-id-repair' ELSE geocoding_source END,
           last_verified_at=CASE
             WHEN $7
               OR ($12::text IS NOT NULL AND (address IS NULL OR btrim(address)=''))
               OR ($13::text IS NOT NULL AND (description IS NULL OR btrim(description)=''))
             THEN now() ELSE last_verified_at
           END,
           rag_status=CASE WHEN content_status='published' AND is_active AND $6 THEN 'pending' ELSE rag_status END,
           rag_indexed_at=CASE WHEN content_status='published' AND is_active AND $6 THEN NULL ELSE rag_indexed_at END
         WHERE id=$1`,
        [
          planned.row.id,
          planned.themeTags,
          planned.aliases,
          planned.protectedTags,
          planned.unescoStatus,
          planned.alesyaEnabled,
          planned.repairGeography,
          planned.entry.city ?? null,
          planned.entry.region ?? null,
          planned.entry.coordinates?.[0] ?? null,
          planned.entry.coordinates?.[1] ?? null,
          planned.entry.address ?? null,
          planned.entry.description ?? null,
        ],
      );
      const after = await snapshotById(client, planned.row.id);
      if (!after) throw new Error(`Catalog row ${planned.row.id} disappeared during update; transaction aborted`);
      await recordChange(client, runId, planned.row.id, "update", before, after);
      report.updated += 1;

      for (const source of planned.entry.sources) {
        if (await insertSourceIfMissing(client, planned.row.id, source, checks.get(source.url), runId, planned.entry.key)) report.sourcesUpserted += 1;
      }
    }

    for (const change of changes.filter((item) => item.action === "match")) {
      const entry = registry.find((candidate) => candidate.key === change.key);
      if (!entry) continue;
      for (const source of entry.sources) {
        if (await insertSourceIfMissing(client, change.catalogId, source, checks.get(source.url), runId, entry.key)) report.sourcesUpserted += 1;
      }
    }

    for (const planned of plannedCreates) {
      const { entry, id, themeTags, protectedTags } = planned;
      const result = await client.query<{ id: string }>(
        `INSERT INTO public.location_catalog (
           id,name_key,name,name_ru,description_key,description,description_ru,
           category,rating,price,duration,image,lat,lng,is_active,city,region,source_category,address,
           content_status,source_reference,last_verified_at,geocoding_source,locale_fallbacks,
           theme_tags,aliases,unesco_status,protected_area_tags,alesya_enabled,taxonomy_verified_at,catalog_version,
           rag_status
         ) VALUES (
           $1,$2,$3,$3,$4,$5,$5,$6,NULL,'','','',$7,$8,false,$9,$10,$11,$12,
           'draft',$13,$14,'official-registry',ARRAY['en','be','zh']::text[],
           $15::text[],$16::text[],$17,$18::text[],$19,now(),2,'pending'
         ) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [
          id,
          `catalog.${id}.name`,
          entry.name,
          `catalog.${id}.description`,
          entry.description,
          entry.category,
          entry.coordinates![0],
          entry.coordinates![1],
          entry.city,
          entry.region,
          entry.sourceCategory ?? entry.category,
          entry.address ?? null,
          `belarus-by-registry:${entry.key}`,
          new Date(),
          themeTags,
          entry.aliases,
          entry.unescoStatus ?? null,
          protectedTags,
          entry.alesyaEnabled ?? true,
        ],
      );
      if (!result.rows[0]) throw new Error(`Safe create collided with catalog id ${id}; transaction aborted`);
      const after = await snapshotById(client, id);
      if (!after) throw new Error(`Created catalog row ${id} could not be read back; transaction aborted`);
      await recordChange(client, runId, id, "create", null, after);
      report.created += 1;

      for (const source of entry.sources) {
        if (await insertSourceIfMissing(client, id, source, checks.get(source.url), runId, entry.key)) report.sourcesUpserted += 1;
      }
    }

    await client.query(
      `UPDATE public.location_catalog_import_runs
       SET status='completed',completed_at=now(),metadata_json=metadata_json || $2::jsonb
       WHERE run_id=$1`,
      [
        runId,
        JSON.stringify({
          created: report.created,
          updated: report.updated,
          matched: report.matched,
          unchanged: report.unchanged,
          needsReview: report.needsReview.length,
          sourcesUpserted: report.sourcesUpserted,
        }),
      ],
    );
  });

  return report;
}
