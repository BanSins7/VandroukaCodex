import "../src/env.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { query } from "../src/db.js";

const sourcePath = path.resolve(process.cwd(), "../data/events-2024-05-05.json");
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
const source = JSON.parse(readFileSync(sourcePath, "utf8")) as { generatedEventCount: number; events: SourceEvent[] };
const errors: string[] = [];

if (source.generatedEventCount !== 179 || source.events.length !== 179) errors.push(`source-events:${source.events.length}`);
const broad = source.events.filter((event) => !event.eventDate);
const verified = source.events.filter((event) => event.dateVerification === "confirmed-2024-research");
if (broad.length !== 37) errors.push(`broad-dates:${broad.length}:expected-37`);
if (verified.length !== 14) errors.push(`verified-date-overrides:${verified.length}:expected-14`);
if (source.events.some((event) => event.sourceYear !== 2024 || (event.eventDate && !event.eventDate.startsWith("2024-")))) {
  errors.push("historical-year-invariant");
}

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
  for (const [field, actual, expected] of comparisons) {
    if (actual !== expected) errors.push(`event-${event.sourceRow}-${field}`);
  }
}

const requiredIds = [
  "dombrovka-lock-augustow-canal-sopotskin",
  "saint-sophia-cathedral-polotsk-vitebskaya-oblast",
  "official-polotsk-transfiguration",
  "kalozha-church-grodno-grodnenskaya-oblast",
  "brest-fortress-brest-brestskaya-oblast",
  "lodging-mir-castle-hotel",
  "lodging-palac-nesvizh",
  "lodging-belye-luga",
  "lodging-nanosy-otdyh",
  "lodging-kvetki-yablyni",
];
const catalogRows = await query<{
  id: string; content_status: string; is_active: boolean; lat: string | number; lng: string | number;
  address: string | null; source_category: string | null; photo_ok: boolean; source_ok: boolean;
}>(
  `SELECT lc.id,lc.content_status,lc.is_active,lc.lat,lc.lng,lc.address,lc.source_category,
          EXISTS (
            SELECT 1 FROM public.location_catalog_photos p
            WHERE p.catalog_id=lc.id AND p.is_approved=true AND p.webp IS NOT NULL
              AND p.width>=1200 AND p.height>=675 AND p.attribution IS NOT NULL
              AND p.license_code IS NOT NULL AND p.source_page_url IS NOT NULL AND p.verified_at IS NOT NULL
          ) AS photo_ok,
          EXISTS (SELECT 1 FROM public.location_catalog_sources s WHERE s.catalog_id=lc.id) AS source_ok
   FROM public.location_catalog lc WHERE lc.id=ANY($1::text[])`,
  [requiredIds],
);
const catalogById = new Map(catalogRows.map((row) => [row.id, row]));
for (const id of requiredIds) {
  const row = catalogById.get(id);
  if (!row) { errors.push(`missing-catalog:${id}`); continue; }
  const lat = Number(row.lat); const lng = Number(row.lng);
  if (row.content_status !== "published" || !row.is_active) errors.push(`not-public:${id}`);
  if (!(lat >= 51 && lat <= 57 && lng >= 23 && lng <= 33)) errors.push(`bad-geo:${id}`);
  if (!row.address?.trim()) errors.push(`missing-address:${id}`);
  if (!row.photo_ok) errors.push(`bad-photo:${id}`);
  if (!row.source_ok) errors.push(`missing-source:${id}`);
  if (id.startsWith("lodging-") && row.source_category !== "lodging") errors.push(`bad-lodging-taxonomy:${id}`);
}

const result = {
  status: errors.length ? "RED" : "GREEN",
  sourceEvents: source.events.length,
  dbEvents: dbEvents.length,
  broadDates: broad.length,
  verifiedDateOverrides: verified.length,
  requiredCatalog: requiredIds.length,
  errors,
};
console.log(JSON.stringify(result, null, 2));
if (errors.length) process.exit(3);
