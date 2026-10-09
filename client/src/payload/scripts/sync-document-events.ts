import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getPayload } from "payload";
import { Pool } from "pg";

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (existsSync(envLocalPath)) process.loadEnvFile(envLocalPath);

process.env.BELTRIP_CMS_SKIP_REVALIDATION = "1";

const SOURCE_FILE_CANDIDATES = [
  path.resolve(process.cwd(), "src/landing/data/eventsDocument2024.json"),
  path.resolve(process.cwd(), "../data/events-2024-05-05.json"),
];

type SourceEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  image: string;
  location?: string;
  price?: string;
  monthIndex: number;
  eventDate?: string | null;
  eventEndDate?: string | null;
  dateLabel?: string;
  link?: string;
  organizer?: string;
  phone?: string;
  email?: string;
  contactInfo?: string;
  sourceDocument: string;
  sourceRow: number;
  sourceYear: number;
  sourceDateRaw?: string;
  sourceKey: string;
  photoSourceType?: string;
  photoAttribution?: string;
  photoLicenseCode?: string;
};

type CatalogPlace = {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
  address: string | null;
  aliases: string[] | null;
  lat: number | string | null;
  lng: number | string | null;
  attribution: string | null;
  license_code: string | null;
  license_url: string | null;
  source_page_url: string | null;
  verified_at: Date | string | null;
};

function findSourceFile() {
  const file = SOURCE_FILE_CANDIDATES.find(existsSync);
  if (!file) throw new Error(`Event source JSON not found. Tried: ${SOURCE_FILE_CANDIDATES.join(", ")}`);
  return file;
}

function normalize(value: unknown) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»„“”'"()]/g, " ")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meaningfulTokens(value: string) {
  const stop = new Set(["г", "гп", "д", "аг", "область", "район", "музей", "центр", "город", "улица", "ул"]);
  return normalize(value).split(" ").filter((token) => token.length >= 4 && !stop.has(token));
}

function placeScore(event: SourceEvent, place: CatalogPlace) {
  const haystack = normalize(`${event.title} ${event.location ?? ""}`);
  const name = normalize(place.name);
  const aliases = Array.isArray(place.aliases) ? place.aliases.map(normalize).filter(Boolean) : [];
  let score = 0;

  if (name.length >= 5 && haystack.includes(name)) score += 10;
  for (const alias of aliases) {
    if (alias.length >= 5 && haystack.includes(alias)) score = Math.max(score, 9);
  }

  const placeTokens = meaningfulTokens(`${place.name} ${(place.aliases ?? []).join(" ")}`);
  const eventTokens = new Set(meaningfulTokens(`${event.title} ${event.location ?? ""}`));
  const overlap = placeTokens.filter((token) => eventTokens.has(token)).length;
  score += Math.min(6, overlap * 2);

  const city = normalize(place.city);
  if (city && haystack.includes(city)) score += 3;
  const address = normalize(place.address);
  if (address && address.length >= 8 && haystack.includes(address)) score += 3;

  // Strong reviewed anchors for recurring source-document venues. These still
  // require a unique best match and a rights-approved stored photo below.
  const eventText = normalize(`${event.title} ${event.location ?? ""}`);
  const placeText = normalize(`${place.id} ${place.name} ${(place.aliases ?? []).join(" ")}`);
  const anchors: Array<[RegExp, RegExp]> = [
    [/мирск|замковый комплекс мир|гп мир/, /mir|мирск/],
    [/несвиж/, /nesvizh|несвиж/],
    [/будслав/, /budslav|будслав/],
    [/александри/, /alexandria|александри/],
    [/беловежск/, /belovezh|беловеж/],
    [/березинск.*заповед/, /berezin|березин/],
    [/строчиц|озерц/, /stroch|строч|museum.*folk/],
    [/ветк/, /vetka|ветк/],
    [/дудут/, /dudut|дудут/],
  ];
  for (const [eventPattern, placePattern] of anchors) {
    if (eventPattern.test(eventText) && placePattern.test(placeText)) score += 12;
  }
  return score;
}

function matchCatalogPlace(event: SourceEvent, places: CatalogPlace[]) {
  const ranked = places
    .map((place) => ({ place, score: placeScore(event, place) }))
    .filter((item) => item.score >= 8)
    .sort((a, b) => b.score - a.score || a.place.id.localeCompare(b.place.id));
  if (!ranked.length) return null;
  if (ranked.length > 1 && ranked[0].score === ranked[1].score && ranked[0].place.id !== ranked[1].place.id) return null;
  return ranked[0].place;
}

function num(value: number | string | null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function run() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const sourceFile = findSourceFile();
  const source = JSON.parse(readFileSync(sourceFile, "utf8")) as { events?: SourceEvent[]; generatedEventCount?: number };
  const sourceEvents = source.events ?? [];
  if (sourceEvents.length !== 179 || source.generatedEventCount !== 179) {
    throw new Error(`Expected exactly 179 source events, got ${sourceEvents.length}`);
  }
  if (sourceEvents.some((event) => event.sourceYear !== 2024 || (event.eventDate && !event.eventDate.startsWith("2024-")))) {
    throw new Error("Source event year invariant failed: the 2024 document must never be shifted to another year");
  }

  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const catalog = await pool.query<CatalogPlace>(`
    SELECT lc.id, lc.name, lc.city, lc.region, lc.address, lc.aliases, lc.lat, lc.lng,
           lcp.attribution, lcp.license_code, lcp.license_url, lcp.source_page_url, lcp.verified_at
      FROM public.location_catalog lc
      JOIN public.location_catalog_photos lcp ON lcp.catalog_id = lc.id
     WHERE lc.content_status = 'published'
       AND lc.is_active = true
       AND lcp.is_approved = true
       AND nullif(trim(coalesce(lcp.attribution, '')), '') IS NOT NULL
       AND nullif(trim(coalesce(lcp.license_code, '')), '') IS NOT NULL
       AND nullif(trim(coalesce(lcp.source_page_url, '')), '') IS NOT NULL
       AND lcp.verified_at IS NOT NULL
       AND lcp.webp IS NOT NULL
       AND lcp.width >= 1200
       AND lcp.height >= 675
  `);

  const { default: config } = await import("../payload.config");
  const payload = await getPayload({ config });
  const existing = await payload.find({
    collection: "events",
    overrideAccess: true,
    where: { source_year: { equals: 2024 } },
    limit: 500,
    pagination: false,
  });
  const bySourceKey = new Map(existing.docs.map((doc: any) => [String(doc.source_key ?? ""), doc]));

  let created = 0;
  let skippedExisting = 0;
  let catalogPhotos = 0;
  let fallbackPhotos = 0;

  for (const event of sourceEvents) {
    // Deploy invokes this import on every release. Seed missing rows only:
    // never overwrite editorial CMS changes with the legacy 2024 snapshot.
    const current: any = bySourceKey.get(event.sourceKey);
    if (current) {
      skippedExisting += 1;
      continue;
    }
    const match = matchCatalogPlace(event, catalog.rows);
    if (match) catalogPhotos += 1;
    else fallbackPhotos += 1;

    const data: any = {
      status: "archived",
      verification_status: "historical",
      featured: false,
      position: event.sourceRow,
      title: event.title,
      slug: event.slug,
      category: event.category,
      description: event.description || "Описание в исходном документе отсутствует.",
      image: match ? `/api/locations/catalog/${encodeURIComponent(match.id)}/photo.webp` : event.image,
      location: event.location || null,
      latitude: match ? num(match.lat) : null,
      longitude: match ? num(match.lng) : null,
      organizer: event.organizer || null,
      phone: event.phone || null,
      email: event.email || null,
      contact_info: event.contactInfo || null,
      price: event.price || null,
      event_date: event.eventDate || null,
      event_end_date: event.eventEndDate || null,
      date_label: event.dateLabel || event.sourceDateRaw || null,
      link: /^https?:\/\//i.test(event.link ?? "") ? event.link : null,
      month_index: event.monthIndex,
      photo_source_type: match ? "catalog" : "beltrip-fallback",
      photo_catalog_id: match?.id ?? null,
      photo_source_url: match?.source_page_url ?? null,
      photo_attribution: match?.attribution ?? event.photoAttribution ?? "BELTRIP category fallback",
      photo_license_code: match?.license_code ?? event.photoLicenseCode ?? "internal",
      photo_license_url: match?.license_url ?? null,
      photo_verified_at: match?.verified_at ? new Date(match.verified_at).toISOString() : new Date().toISOString(),
      source_key: event.sourceKey,
      source_document: event.sourceDocument,
      source_row: event.sourceRow,
      source_year: 2024,
      source_date_raw: event.sourceDateRaw || event.dateLabel || null,
    };

    await payload.create({ collection: "events", overrideAccess: true, data });
    created += 1;
  }

  await pool.end();
  console.log(`[events] source=${sourceFile}`);
  console.log(`[events] imported=${sourceEvents.length} created=${created} skippedExisting=${skippedExisting}`);
  console.log(`[events] photo-from-catalog=${catalogPhotos} beltrip-fallback=${fallbackPhotos}`);
  console.log("[events] all source rows remain status=archived, sourceYear=2024; no date shifting performed");
}

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[events] sync failed", error);
    process.exit(1);
  });
