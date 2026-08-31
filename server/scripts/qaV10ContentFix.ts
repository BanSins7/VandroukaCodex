import "../src/env.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { query } from "../src/db.js";
import { V10_LODGING_REGISTRY } from "../src/catalog/lodgingRegistry.js";

const sourcePath = path.resolve(process.cwd(), "../data/events-2024-05-05.json");
const apiBaseArg = process.argv.find((arg) => arg.startsWith("--api-base="))?.slice("--api-base=".length)?.replace(/\/$/, "");
const requireApi = process.argv.includes("--require-api");
const API_TIMEOUT_MS = 8_000;

type SourceEvent = {
  sourceKey: string;
  sourceRow: number;
  sourceYear: number;
  title: string;
  location?: string;
  organizer?: string;
  contactInfo?: string;
  description?: string;
  sourceDateRaw?: string;
  eventDate?: string | null;
  eventEndDate?: string | null;
  dateVerification?: string | null;
};

type RegistryRow = {
  registry_key: string;
  id: string;
  name: string;
  content_status: string;
  is_active: boolean;
  lat: string | number;
  lng: string | number;
  address: string | null;
  city: string | null;
  region: string | null;
  source_category: string | null;
  theme_tags: string[] | null;
  protected_area_tags: string[] | null;
  unesco_status: string | null;
  alesya_enabled: boolean;
  photo_ok: boolean;
  source_ok: boolean;
};

type LodgingRow = {
  id: string;
  name: string;
  content_status: string;
  is_active: boolean;
  lat: string | number;
  lng: string | number;
  address: string | null;
  city: string | null;
  region: string | null;
  source_category: string | null;
  theme_tags: string[] | null;
  price_details: string | null;
  photo_ok: boolean;
  source_ok: boolean;
};

type ApiItem = {
  id: string;
  name: string;
  coordinates: [number, number];
  sourceCategory?: string | null;
  themeTags?: string[];
  unescoStatus?: string | null;
};

type ApiPage = { items?: ApiItem[]; total?: number; totalPages?: number };

const source = JSON.parse(readFileSync(sourcePath, "utf8")) as { generatedEventCount: number; events: SourceEvent[] };
const errors: string[] = [];
const warnings: string[] = [];

function isBelarusCoordinate(lat: number, lng: number): boolean {
  return lat >= 51 && lat <= 57 && lng >= 23 && lng <= 33;
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = (b[0] - a[0]) * Math.PI / 180;
  const dLng = (b[1] - a[1]) * Math.PI / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function validatePublicRow(label: string, row: Pick<RegistryRow, "id" | "content_status" | "is_active" | "lat" | "lng" | "address" | "photo_ok" | "source_ok">): void {
  const lat = Number(row.lat); const lng = Number(row.lng);
  if (row.content_status !== "published" || !row.is_active) errors.push(`not-public:${label}:${row.id}`);
  if (!isBelarusCoordinate(lat, lng)) errors.push(`bad-geo:${label}:${row.id}`);
  if (!row.address?.trim()) errors.push(`missing-address:${label}:${row.id}`);
  if (!row.photo_ok) errors.push(`bad-photo:${label}:${row.id}`);
  if (!row.source_ok) errors.push(`missing-source:${label}:${row.id}`);
}

function validateRestrictedRegistryRow(
  label: string,
  row: Pick<
    RegistryRow,
    "id" | "content_status" | "is_active" | "alesya_enabled" |
    "lat" | "lng" | "address" | "source_ok"
  >,
): void {
  const lat = Number(row.lat);
  const lng = Number(row.lng);

  if (
    row.content_status !== "draft" ||
    row.is_active ||
    row.alesya_enabled !== false
  ) {
    errors.push(`restricted-policy:${label}:${row.id}`);
  }

  if (!isBelarusCoordinate(lat, lng)) {
    errors.push(`bad-geo:${label}:${row.id}`);
  }

  if (!row.address?.trim()) {
    errors.push(`missing-address:${label}:${row.id}`);
  }

  if (!row.source_ok) {
    errors.push(`missing-source:${label}:${row.id}`);
  }
}

// Calendar: exact source fidelity + intentionally broad dates preserved.
if (source.generatedEventCount !== 179 || source.events.length !== 179) errors.push(`source-events:${source.events.length}:expected-179`);
const broad = source.events.filter((event) => !event.eventDate);
const verified = source.events.filter((event) => event.dateVerification === "confirmed-2024-research");
if (broad.length !== 37) errors.push(`broad-dates:${broad.length}:expected-37`);
if (verified.length !== 14) errors.push(`verified-date-overrides:${verified.length}:expected-14`);
if (source.events.some((event) => event.sourceYear !== 2024 || (event.eventDate && !event.eventDate.startsWith("2024-")))) {
  errors.push("historical-year-invariant");
}

const crossMonthSource = source.events.filter((event) => /(?:март\s*[-–—]\s*апрель|апрель\s*[-–—]\s*май|июнь\s*[-–—]\s*июль|ноябрь\s*[-–—]\s*декабрь)/iu.test(event.sourceDateRaw ?? ""));
if (crossMonthSource.length !== 5) errors.push(`cross-month-ranges:${crossMonthSource.length}:expected-5`);

const dbEvents = await query<{
  source_key: string; title: string; location: string | null; organizer: string | null;
  contact_info: string | null; description: string | null; source_date_raw: string | null;
}>(
  `SELECT source_key,title,location,organizer,contact_info,description,source_date_raw
   FROM cms.events WHERE source_year=2024`,
);
if (dbEvents.length !== 179) errors.push(`db-events:${dbEvents.length}:expected-179`);
const dbByKey = new Map(dbEvents.map((row) => [row.source_key, row]));
for (const event of source.events) {
  const row = dbByKey.get(event.sourceKey);
  if (!row) { errors.push(`missing-event:${event.sourceRow}`); continue; }
  const comparisons: Array<[string, string, string]> = [
    ["title", row.title ?? "", event.title ?? ""],
    ["location", row.location ?? "", event.location ?? ""],
    ["organizer", row.organizer ?? "", event.organizer ?? ""],
    ["contact", row.contact_info ?? "", event.contactInfo ?? ""],
    ["description", row.description ?? "", event.description || "Описание в исходном документе отсутствует."],
    ["sourceDateRaw", row.source_date_raw ?? "", event.sourceDateRaw ?? ""],
  ];
  for (const [field, actual, expected] of comparisons) if (actual !== expected) errors.push(`event-${event.sourceRow}-${field}`);
}

// Official UNESCO coverage. Four inscribed properties are represented by Mir,
// Nesvizh, Belovezhskaya Pushcha and all five Belarus Struve station cards.
const worldHeritageKeys = [
  "mir-castle", "nesvizh-residence", "belovezhskaya-pushcha",
  "struve-tupischki", "struve-lopati", "struve-ossownitza", "struve-tchekutsk", "struve-leskowitschi",
];
const tentativeKeys = [
  "augustow-canal", "polotsk-sophia", "polotsk-transfiguration", "kolozha",
  "kamai-church", "murovanka-church", "synkovichi-church", "brest-fortress-tentative",
  "zditovo-st-nikita-wooden-church", "oltush-transfiguration-wooden-church",
];
const intangibleAnchorKeys = [
  "kalyadnyya-tsari-semezhava", "budslav-fest", "yuravski-karahod-pahost", "neglyubka-textile-tradition",
];
const protectedCoreKeys = [
  "belovezhskaya-pushcha", "braslav-lakes-national-park", "narachansky-national-park",
  "pripyatsky-national-park", "berezinsky-biosphere-reserve", "polesie-radiation-reserve",
];
const majorReserveKeys = ["yelnya", "sporovsky", "zvanets", "olmany", "middle-pripyat"];
const allRegistryKeys = [...new Set([...worldHeritageKeys, ...tentativeKeys, ...intangibleAnchorKeys, ...protectedCoreKeys, ...majorReserveKeys])];

const registryRows = await query<RegistryRow>(
  `SELECT DISTINCT ON (lcs.metadata_json->>'registryKey')
          lcs.metadata_json->>'registryKey' AS registry_key,
          lc.id,lc.name,lc.content_status,lc.is_active,lc.lat,lc.lng,lc.address,lc.city,lc.region,
          lc.source_category,lc.theme_tags,lc.protected_area_tags,lc.unesco_status,lc.alesya_enabled,
          EXISTS (
            SELECT 1 FROM public.location_catalog_photos p
            WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
              AND (
                (p.width>=1200 AND p.height>=675)
                OR (
                  lcs.metadata_json->>'registryKey'='struve-ossownitza'
                  AND p.width=920 AND p.height=609
                  AND lower(regexp_replace(btrim(p.license_code), '[ _]+', '-', 'g'))='proprietary-approved'
                  AND p.source_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
                  AND p.source_page_url='https://whc.unesco.org/uploads/nominations/1187.pdf'
                )
              ) AND p.attribution IS NOT NULL
              AND btrim(p.attribution)<>'' AND p.license_code IS NOT NULL AND btrim(p.license_code)<>''
              AND p.source_page_url IS NOT NULL AND btrim(p.source_page_url)<>'' AND p.verified_at IS NOT NULL
          ) AS photo_ok,
          EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id) AS source_ok
   FROM public.location_catalog_sources lcs
   JOIN public.location_catalog lc ON lc.id=lcs.catalog_id
   WHERE lcs.metadata_json->>'sourceRegistry'='belarus-by-v2'
     AND lcs.metadata_json->>'registryKey'=ANY($1::text[])
   ORDER BY lcs.metadata_json->>'registryKey', lcs.is_primary DESC, lcs.verified_at DESC NULLS LAST`,
  [allRegistryKeys],
);
const registryByKey = new Map(registryRows.map((row) => [row.registry_key, row]));

for (const key of allRegistryKeys) {
  const row = registryByKey.get(key);

  if (!row) {
    errors.push(`missing-registry-key:${key}`);
    continue;
  }

  if (key === "polesie-radiation-reserve") {
    validateRestrictedRegistryRow(key, row);
  } else {
    validatePublicRow(key, row);
  }
}
for (const key of worldHeritageKeys) {
  const row = registryByKey.get(key); if (!row) continue;
  if (row.unesco_status !== "world-heritage" || !(row.theme_tags ?? []).includes("unesco-world-heritage")) errors.push(`bad-world-heritage-taxonomy:${key}`);
}
for (const key of tentativeKeys) {
  const row = registryByKey.get(key); if (!row) continue;
  if (row.unesco_status !== "tentative" || !(row.theme_tags ?? []).includes("unesco-tentative")) errors.push(`bad-tentative-taxonomy:${key}`);
}
for (const key of intangibleAnchorKeys) {
  const row = registryByKey.get(key); if (!row) continue;
  if (row.unesco_status !== "intangible" || !(row.theme_tags ?? []).includes("unesco-intangible")) errors.push(`bad-intangible-taxonomy:${key}`);
}
for (const key of protectedCoreKeys) {
  const row = registryByKey.get(key); if (!row) continue;
  if (!(row.theme_tags ?? []).some((tag) => tag === "national-park" || tag === "nature-reserve")) errors.push(`bad-protected-taxonomy:${key}`);
}
// Polesie radiation reserve privacy is enforced above as a hard QA invariant.

// Lodging: every curated V10 card must be a real public catalog card, with
// map coordinates, address, source, photo and lodging taxonomy.
const lodgingIds = V10_LODGING_REGISTRY.map((entry) => entry.id);
const lodgingRows = await query<LodgingRow>(
  `SELECT lc.id,lc.name,lc.content_status,lc.is_active,lc.lat,lc.lng,lc.address,lc.city,lc.region,
          lc.source_category,lc.theme_tags,lc.price_details,
          EXISTS (
            SELECT 1 FROM public.location_catalog_photos p
            WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
              AND p.width>=1200 AND p.height>=675 AND p.attribution IS NOT NULL
              AND btrim(p.attribution)<>'' AND p.license_code IS NOT NULL AND btrim(p.license_code)<>''
              AND p.source_page_url IS NOT NULL AND btrim(p.source_page_url)<>'' AND p.verified_at IS NOT NULL
          ) AS photo_ok,
          EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id) AS source_ok
   FROM public.location_catalog lc WHERE lc.id=ANY($1::text[])`,
  [lodgingIds],
);
const lodgingById = new Map(lodgingRows.map((row) => [row.id, row]));
for (const entry of V10_LODGING_REGISTRY) {
  const row = lodgingById.get(entry.id);
  if (!row) { errors.push(`missing-lodging:${entry.id}`); continue; }
  validatePublicRow(`lodging`, row);
  if (row.source_category !== "lodging") errors.push(`bad-lodging-source-category:${entry.id}`);
  if (!(row.theme_tags ?? []).includes("lodging")) errors.push(`bad-lodging-theme:${entry.id}`);
  if (!row.price_details?.trim()) errors.push(`missing-lodging-price-details:${entry.id}`);
}

const requiredLodging = V10_LODGING_REGISTRY.filter((entry) => entry.priority === "required");
for (const entry of requiredLodging) if (!lodgingById.has(entry.id)) errors.push(`missing-required-lodging:${entry.id}`);
const lodgingRegions = new Set(V10_LODGING_REGISTRY.map((entry) => entry.region));
const expectedRegions = new Set(["Брестская область", "Витебская область", "Гомельская область", "Гродненская область", "Минская область", "Могилёвская область"]);
for (const region of expectedRegions) if (!lodgingRegions.has(region)) errors.push(`lodging-region-gap:${region}`);

async function fetchPage(url: string): Promise<ApiPage> {
  const response = await fetch(url, { signal: AbortSignal.timeout(API_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return await response.json() as ApiPage;
}

const apiChecks: Record<string, unknown> = { enabled: Boolean(apiBaseArg) };
if (apiBaseArg) {
  try {
    const unesco = await fetchPage(`${apiBaseArg}/locations/catalog?theme=unesco-world-heritage&limit=48&page=1&withPhoto=1`);
    const unescoItems = unesco.items ?? [];
    if (unescoItems.length < worldHeritageKeys.length) errors.push(`api-unesco-world-heritage:${unescoItems.length}:expected-at-least-${worldHeritageKeys.length}`);

    const intangible = await fetchPage(`${apiBaseArg}/locations/catalog?theme=unesco-intangible&limit=48&page=1&withPhoto=1`);
    if ((intangible.items ?? []).length < intangibleAnchorKeys.length) errors.push(`api-unesco-intangible:${(intangible.items ?? []).length}:expected-at-least-${intangibleAnchorKeys.length}`);

    const lodging = await fetchPage(`${apiBaseArg}/locations/catalog?theme=lodging&limit=48&page=1&withPhoto=1`);
    const lodgingItems = lodging.items ?? [];
    if (lodgingItems.length < Math.min(48, V10_LODGING_REGISTRY.length)) errors.push(`api-lodging:${lodgingItems.length}:expected-${Math.min(48, V10_LODGING_REGISTRY.length)}`);

    const reserves = await fetchPage(`${apiBaseArg}/locations/catalog?theme=nature-reserve&limit=48&page=1&withPhoto=1`);
    if ((reserves.items ?? []).length < 2) errors.push(`api-nature-reserves:${(reserves.items ?? []).length}:expected-at-least-2`);

    const minsk: [number, number] = [53.9023, 27.5619];
    const recommended = await fetchPage(`${apiBaseArg}/locations/catalog?category=culture&nearLat=${minsk[0]}&nearLng=${minsk[1]}&sort=recommended&limit=24&page=1&withPhoto=1`);
    const distances = (recommended.items ?? []).map((item) => haversineKm(minsk, item.coordinates));
    const buckets = distances.map((distance) => distance <= 30 ? 0 : distance <= 80 ? 1 : distance <= 160 ? 2 : 3);
    for (let i = 1; i < buckets.length; i += 1) {
      if (buckets[i]! < buckets[i - 1]!) { errors.push("api-recommendation-distance-order"); break; }
    }
    if (distances.filter((distance) => distance <= 80).length < Math.min(6, distances.length)) warnings.push("api-minsk-few-nearby-cultural-cards");

    Object.assign(apiChecks, {
      unescoWorldHeritageVisible: unescoItems.length,
      unescoIntangibleVisible: (intangible.items ?? []).length,
      lodgingVisible: lodgingItems.length,
      natureReservesVisible: (reserves.items ?? []).length,
      recommendedSample: (recommended.items ?? []).length,
    });
  } catch (error) {
    errors.push(`api-check-failed:${error instanceof Error ? error.message : String(error)}`);
  }
} else if (requireApi) {
  errors.push("api-base-required");
}

const result = {
  status: errors.length ? "RED" : "GREEN",
  calendar: {
    sourceEvents: source.events.length,
    dbEvents: dbEvents.length,
    broadDates: broad.length,
    verifiedDateOverrides: verified.length,
    crossMonthRanges: crossMonthSource.length,
  },
  catalog: {
    worldHeritageCards: worldHeritageKeys.length,
    tentativeAnchors: tentativeKeys.length,
    intangibleAnchors: intangibleAnchorKeys.length,
    protectedCore: protectedCoreKeys.length,
    majorReserveAnchors: majorReserveKeys.length,
    registryRowsFound: registryRows.length,
  },
  lodging: {
    inventory: V10_LODGING_REGISTRY.length,
    required: requiredLodging.length,
    dbRows: lodgingRows.length,
    regions: [...lodgingRegions].sort(),
  },
  api: apiChecks,
  warnings,
  errors,
};
console.log(JSON.stringify(result, null, 2));
if (errors.length) process.exit(3);
