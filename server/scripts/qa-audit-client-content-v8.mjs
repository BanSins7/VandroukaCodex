import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import dotenv from "dotenv";

const { Pool } = pg;

function arg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((v) => v.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function loadEnv() {
  const explicit = arg("env-file");
  const mode = process.env.APP_ENV || process.env.NODE_ENV || "development";
  const candidate = explicit || (mode === "production" ? ".env.production" : ".env.local");
  const envPath = path.resolve(process.cwd(), candidate);
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: false });
  else dotenv.config({ override: false });
  return envPath;
}

function normalize(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/і/g, "и")
    .replace(/ў/g, "у")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validBelarusCoord(lat, lng) {
  const a = Number(lat), b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && a >= 51 && a <= 57 && b >= 23 && b <= 33;
}

const allowedLicenses = new Set([
  "cc0", "cc-by-2.0", "cc-by-3.0", "cc-by-4.0",
  "cc-by-sa-2.0", "cc-by-sa-3.0", "cc-by-sa-4.0",
  "public-domain", "pexels-license", "proprietary-approved",
]);

function photoPublishable(r) {
  return Boolean(
    r.photo_catalog_id &&
    r.photo_is_approved &&
    r.photo_attribution &&
    allowedLicenses.has(String(r.photo_license_code || "").toLowerCase()) &&
    r.photo_source_page_url &&
    r.photo_verified_at
  );
}

function isLodging(r) {
  const text = normalize([
    r.category, r.source_category, r.name_ru, r.name,
    ...(r.source_tags || []),
  ].join(" "));
  return /(lodg|hotel|hostel|guest|stay|resort|санатор|гостиниц|отел|хостел|усадьб|пансионат)/i.test(text);
}

function haystack(r) {
  return normalize([
    r.id, r.name, r.name_ru, r.name_be, r.name_en,
    r.city, r.region, r.source_category,
    ...(r.aliases || []), ...(r.source_tags || []), ...(r.theme_tags || []),
  ].join(" "));
}

function matchAny(rows, needles, predicate = () => true) {
  const ns = needles.map(normalize);
  return rows.filter((r) => predicate(r) && ns.some((n) => haystack(r).includes(n)));
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

const envPath = loadEnv();
const dbUrl = process.env.DATABASE_URL?.trim();
if (!dbUrl) throw new Error("DATABASE_URL is required");

const backend = (arg("backend", process.env.BACKEND_URL || "http://localhost:4000")).replace(/\/$/, "");
const outDir = path.resolve(process.cwd(), arg("out-dir", ".."));
fs.mkdirSync(outDir, { recursive: true });

const pool = new Pool({ connectionString: dbUrl, max: 3 });

const catalogSql = `
SELECT
  lc.id, lc.name, lc.name_ru, lc.name_be, lc.name_en,
  lc.category, lc.source_category, lc.city, lc.region,
  lc.lat, lc.lng, lc.address,
  lc.source_tags, lc.theme_tags, lc.aliases, lc.unesco_status, lc.protected_area_tags,
  lc.entry_fee, lc.entry_fee_source_url, lc.entry_fee_source_reference, lc.entry_fee_verified_at,
  lc.source_url, lc.source_reference, lc.last_verified_at, lc.stale_after,
  lc.content_status, lc.is_active,
  p.catalog_id AS photo_catalog_id, p.width AS photo_width, p.height AS photo_height,
  p.byte_size AS photo_byte_size, p.attribution AS photo_attribution,
  p.license_code AS photo_license_code, p.license_url AS photo_license_url,
  p.source_page_url AS photo_source_page_url, p.verified_at AS photo_verified_at,
  p.is_approved AS photo_is_approved
FROM public.location_catalog lc
LEFT JOIN public.location_catalog_photos p ON p.catalog_id = lc.id
WHERE lc.is_active = true AND lc.content_status = 'published'
ORDER BY COALESCE(lc.name_ru, lc.name), lc.id
`;

const eventSql = `
SELECT source_key, source_row, source_year, title, category, description, location,
       organizer, phone, email, contact_info, price, date_label, source_date_raw,
       month_index, status, verification_status,
       CASE WHEN event_date IS NULL THEN NULL ELSE to_char(event_date AT TIME ZONE 'UTC','YYYY-MM-DD') END AS event_date,
       CASE WHEN event_end_date IS NULL THEN NULL ELSE to_char(event_end_date AT TIME ZONE 'UTC','YYYY-MM-DD') END AS event_end_date
FROM cms.events
WHERE source_year = 2024
ORDER BY source_row NULLS LAST, source_key
`;

const [catalogRes, eventRes] = await Promise.all([
  pool.query(catalogSql),
  pool.query(eventSql).catch((e) => ({ rows: [], error: e })),
]);
await pool.end();

const rows = catalogRes.rows;
const eventRows = eventRes.rows || [];

const canonicalPath = path.resolve(process.cwd(), "../client/src/landing/data/eventsDocument2024.json");
let canonical = null;
if (fs.existsSync(canonicalPath)) {
  canonical = JSON.parse(fs.readFileSync(canonicalPath, "utf8"));
}

const publicPhotoRows = rows.filter(photoPublishable);
const coordsBad = rows.filter((r) => !validBelarusCoord(r.lat, r.lng));
const priceVerified = rows.filter((r) => r.entry_fee != null && (r.entry_fee_source_url || r.entry_fee_source_reference));
const priceUnverified = rows.filter((r) => r.entry_fee != null && !(r.entry_fee_source_url || r.entry_fee_source_reference));
const photoSmall = publicPhotoRows.filter((r) => Number(r.photo_width || 0) < 800 || Number(r.photo_height || 0) < 500);
const lodging = rows.filter(isLodging);
const lodgingPublic = lodging.filter(photoPublishable);

const requirements = [
  { id: "unesco-mir", label: "Мирский замок (ЮНЕСКО)", needles: ["мирский замок", "замковый комплекс мир"] },
  { id: "unesco-nesvizh", label: "Несвижский замок/резиденция Радзивиллов (ЮНЕСКО)", needles: ["несвиж", "резиденц радзивилл"] },
  { id: "unesco-belovezh", label: "Беловежская пуща (ЮНЕСКО/нацпарк)", needles: ["беловежская пуща"] },
  { id: "unesco-struve", label: "Дуга Струве", needles: ["дуга струве", "струве"] },
  { id: "brest", label: "Брестская крепость", needles: ["брестская крепость"] },
  { id: "polotsk-sophia", label: "Софийский собор в Полоцке", needles: ["софийский собор", "софийский собор полоцк"] },
  { id: "kolozha", label: "Коложская церковь", needles: ["коложская", "борисоглебская церковь"] },
  { id: "augustow", label: "Августовский канал", needles: ["августовский канал"] },
  { id: "naroch", label: "Нарочанский национальный парк", needles: ["нарочанский национальный парк"] },
  { id: "braslav", label: "Национальный парк «Браславские озёра»", needles: ["браславские озера", "браславские озера национальный парк"] },
  { id: "pripyat", label: "Припятский национальный парк", needles: ["припятский национальный парк"] },
  { id: "berezinsky", label: "Березинский биосферный заповедник", needles: ["березинский биосферный заповедник"] },
  { id: "polessie", label: "Полесский радиационно-экологический заповедник", needles: ["полесский радиационно экологический заповедник"] },
];

const lodgingRequirements = [
  { id: "hotel-mir", label: "Замковый отель в Мирском замке", needles: ["мирский замок", "замковый отель мир"] },
  { id: "hotel-palac", label: "Замковый отель «Палац» в Несвиже", needles: ["палац", "palac"] },
  { id: "belie-luga", label: "Белые луга", needles: ["белые луга", "белыя луги"] },
  { id: "nanosy", label: "Наносы Отдых", needles: ["наносы отдых", "наносы"] },
  { id: "kvetki", label: "Кветкі яблыні / Кветки яблони", needles: ["кветки яблыни", "кветки яблони", "кветкі яблыні"] },
];

function requirementResult(req, requireLodging = false) {
  const found = matchAny(rows, req.needles, requireLodging ? isLodging : () => true);
  const publicFound = found.filter(photoPublishable);
  return {
    ...req,
    found: found.map((r) => ({ id: r.id, name: r.name_ru || r.name, city: r.city, lodging: isLodging(r), photoPublic: photoPublishable(r) })),
    dbPresent: found.length > 0,
    publicCardPresent: publicFound.length > 0,
  };
}

const reqResults = requirements.map((r) => requirementResult(r));
const lodgingReqResults = lodgingRequirements.map((r) => requirementResult(r, true));

let api = { ok: false, error: null, total: null, items: [] };
try {
  const first = await fetch(`${backend}/api/locations/catalog?withPhoto=1&limit=80&page=1`, { signal: AbortSignal.timeout(5000) });
  if (!first.ok) throw new Error(`HTTP ${first.status}`);
  const body = await first.json();
  api.ok = true;
  api.total = body.total ?? null;
  api.items.push(...(body.items || []));
  const pages = Math.max(1, Number(body.totalPages || 1));
  for (let page = 2; page <= pages; page += 1) {
    const res = await fetch(`${backend}/api/locations/catalog?withPhoto=1&limit=80&page=${page}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`page ${page}: HTTP ${res.status}`);
    const b = await res.json();
    api.items.push(...(b.items || []));
  }
} catch (e) {
  api.error = e instanceof Error ? e.message : String(e);
}

let eventAudit = {
  dbCount: eventRows.length,
  expectedCount: canonical?.events?.length ?? null,
  sourceShaMatches: null,
  missingSourceKeys: [],
  extraSourceKeys: [],
  fieldMismatches: [],
  broadDates: 0,
  crossMonthBroadDates: [],
  organizerDotTruncationCandidates: [],
};

if (canonical?.events) {
  const byDb = new Map(eventRows.map((r) => [String(r.source_key || ""), r]));
  const byExpected = new Map(canonical.events.map((e) => [String(e.sourceKey || ""), e]));
  eventAudit.sourceShaMatches = canonical.sourceSha256 === "e3ecef7f3e09c9ffaf72d5fde5a535e5be4aa60bf87898ecd1ea1568c55c6ff0";
  eventAudit.missingSourceKeys = [...byExpected.keys()].filter((k) => !byDb.has(k));
  eventAudit.extraSourceKeys = [...byDb.keys()].filter((k) => !byExpected.has(k));

  const fields = [
    ["title", "title"], ["category", "category"], ["description", "description"],
    ["location", "location"], ["contact_info", "contactInfo"], ["date_label", "dateLabel"],
    ["source_date_raw", "sourceDateRaw"], ["month_index", "monthIndex"],
    ["event_date", "eventDate"], ["event_end_date", "eventEndDate"],
  ];
  for (const [key, exp] of byExpected) {
    const db = byDb.get(key);
    if (!db) continue;
    for (const [dbField, expField] of fields) {
      const a = db[dbField] == null ? "" : String(db[dbField]);
      const b = exp[expField] == null ? "" : String(exp[expField]);
      if (a !== b) {
        eventAudit.fieldMismatches.push({ sourceKey: key, title: exp.title, field: dbField, expected: b, actual: a });
      }
    }
  }

  const broad = canonical.events.filter((e) => !e.eventDate);
  eventAudit.broadDates = broad.length;
  eventAudit.crossMonthBroadDates = broad
    .filter((e) => /(?:март-апрель|апрель-май|июнь-июль|ноябрь-декабрь)/i.test(e.dateLabel || ""))
    .map((e) => ({ title: e.title, dateLabel: e.dateLabel, monthIndex: e.monthIndex }));

  eventAudit.organizerDotTruncationCandidates = canonical.events
    .filter((e) => e.contactInfo && e.organizer && String(e.organizer) !== String(e.contactInfo).slice(0, 240))
    .map((e) => ({ sourceKey: e.sourceKey, title: e.title, organizer: e.organizer, contactInfo: e.contactInfo }))
    .slice(0, 30);
}

const summary = {
  generatedAt: new Date().toISOString(),
  envPath,
  backend,
  catalog: {
    publishedActive: rows.length,
    validCoords: rows.length - coordsBad.length,
    invalidOrMissingCoords: coordsBad.length,
    publishablePhotos: publicPhotoRows.length,
    noPublishablePhoto: rows.length - publicPhotoRows.length,
    lowResolutionPublishablePhoto: photoSmall.length,
    verifiedEntryFee: priceVerified.length,
    unverifiedEntryFee: priceUnverified.length,
    noEntryFee: rows.length - priceVerified.length - priceUnverified.length,
    lodgingRows: lodging.length,
    lodgingWithPublishablePhoto: lodgingPublic.length,
    apiWithPhotoOk: api.ok,
    apiVisibleTotal: api.total,
    apiVisibleFetched: api.items.length,
    apiError: api.error,
  },
  clientCriticalPlaces: reqResults,
  clientCriticalLodging: lodgingReqResults,
  events: eventAudit,
};

const jsonPath = path.join(outDir, "qa-content-audit-v8.json");
fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), "utf8");

const missingCritical = reqResults.filter((r) => !r.publicCardPresent);
const missingLodging = lodgingReqResults.filter((r) => !r.publicCardPresent);

const md = `# BELTRIP — Runtime content QA V8

Generated: ${summary.generatedAt}

## Catalog — live DB

| Metric | Value |
|---|---:|
| Active + published DB rows | ${rows.length} |
| Valid Belarus coordinates | ${rows.length - coordsBad.length} |
| Missing/invalid coordinates | ${coordsBad.length} |
| Publishable rights-approved photos | ${publicPhotoRows.length} |
| Rows without publishable photo | ${rows.length - publicPhotoRows.length} |
| Low-resolution publishable photos (<800×500) | ${photoSmall.length} |
| Verified entry fee | ${priceVerified.length} |
| Entry fee without verification source | ${priceUnverified.length} |
| No entry fee | ${rows.length - priceVerified.length - priceUnverified.length} |
| Lodging rows | ${lodging.length} |
| Lodging with public photo | ${lodgingPublic.length} |
| Public API withPhoto total | ${api.total ?? "unavailable"} |

## Client-critical attractions

${reqResults.map((r) => `- ${r.publicCardPresent ? "PASS" : "FAIL"} — ${r.label}${r.found.length ? ` — ${r.found.map((x) => `${x.name} [${x.id}]${x.photoPublic ? "" : " (not public-photo-ready)"}`).join("; ")}` : " — not found"}`).join("\n")}

## Client-critical lodging

${lodgingReqResults.map((r) => `- ${r.publicCardPresent ? "PASS" : "FAIL"} — ${r.label}${r.found.length ? ` — ${r.found.map((x) => `${x.name} [${x.id}]${x.photoPublic ? "" : " (not public-photo-ready)"}`).join("; ")}` : " — not found as lodging"}`).join("\n")}

## Events 2024 — live CMS vs canonical document snapshot

- Expected source rows: ${eventAudit.expectedCount ?? "n/a"}
- DB rows source_year=2024: ${eventAudit.dbCount}
- Missing source keys: ${eventAudit.missingSourceKeys.length}
- Extra source keys: ${eventAudit.extraSourceKeys.length}
- Source-field mismatches: ${eventAudit.fieldMismatches.length}
- Broad/non-exact source dates: ${eventAudit.broadDates}
- Cross-month broad ranges: ${eventAudit.crossMonthBroadDates.length}
- Organizer truncation candidates in current generated snapshot: ${eventAudit.organizerDotTruncationCandidates.length} shown (known generator issue can affect more)

## Blocking verdict

${missingCritical.length ? `Critical attraction public-card gaps: ${missingCritical.map((r) => r.label).join(", ")}.` : "Critical attraction checklist is public-card complete."}

${missingLodging.length ? `Critical lodging public-card gaps: ${missingLodging.map((r) => r.label).join(", ")}.` : "Critical lodging checklist is public-card complete."}

Open the generated HTML gallery for direct visual photo QA.
`;
const mdPath = path.join(outDir, "qa-content-audit-v8.md");
fs.writeFileSync(mdPath, md, "utf8");

const cards = rows.map((r) => {
  const pub = photoPublishable(r);
  const coord = validBelarusCoord(r.lat, r.lng);
  const priceOk = r.entry_fee != null && (r.entry_fee_source_url || r.entry_fee_source_reference);
  const img = pub ? `${backend}/api/locations/catalog/${encodeURIComponent(r.id)}/photo.webp` : "";
  return `<article class="card ${pub && coord ? "" : "bad"}">
    ${img ? `<img loading="lazy" src="${escapeHtml(img)}" alt="">` : `<div class="noimg">NO PUBLIC PHOTO</div>`}
    <h3>${escapeHtml(r.name_ru || r.name)} <small>${escapeHtml(r.id)}</small></h3>
    <p>${escapeHtml(r.city || "")}${r.region ? ` · ${escapeHtml(r.region)}` : ""}</p>
    <p>coords: ${escapeHtml(r.lat)}, ${escapeHtml(r.lng)} ${coord ? "✓" : "✗"}</p>
    <p>photo: ${pub ? `✓ ${r.photo_width}×${r.photo_height} · ${escapeHtml(r.photo_license_code)}` : "✗"}</p>
    <p>price: ${r.entry_fee != null ? `${escapeHtml(r.entry_fee)} BYN ${priceOk ? "✓ verified" : "⚠ no source"}` : "unknown"}</p>
    <p>UNESCO: ${escapeHtml(r.unesco_status || "—")} · themes: ${escapeHtml((r.theme_tags || []).join(", "))}</p>
    <p>lodging: ${isLodging(r) ? "YES" : "no"}</p>
  </article>`;
}).join("\n");

const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8">
<title>BELTRIP content QA V8</title>
<style>
body{font-family:system-ui,sans-serif;margin:24px;background:#f6f7f8;color:#111}
header{max-width:1100px;margin:auto auto 24px} .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.card{background:#fff;border:1px solid #ddd;border-radius:14px;padding:12px;overflow:hidden}.card.bad{border-color:#d33}
.card img,.noimg{width:100%;height:190px;object-fit:cover;border-radius:10px;background:#ddd;display:flex;align-items:center;justify-content:center}
h3{font-size:17px;margin:10px 0 5px} small{font-size:10px;color:#777;font-weight:400;word-break:break-all}
p{font-size:13px;margin:5px 0}.fail{color:#b00}.pass{color:#087}
</style></head><body><header>
<h1>BELTRIP — live catalog visual QA</h1>
<p>Active/published: ${rows.length}; public photo ready: ${publicPhotoRows.length}; verified price: ${priceVerified.length}; invalid coords: ${coordsBad.length}.</p>
<p class="${missingCritical.length ? "fail":"pass"}">Critical attraction gaps: ${missingCritical.length}</p>
<p class="${missingLodging.length ? "fail":"pass"}">Critical lodging gaps: ${missingLodging.length}</p>
<p>Images below are loaded from ${escapeHtml(backend)}. Keep backend running while reviewing.</p>
</header><main class="grid">${cards}</main></body></html>`;

const htmlPath = path.join(outDir, "qa-content-audit-v8.html");
fs.writeFileSync(htmlPath, html, "utf8");

console.log("");
console.log("BELTRIP Runtime Content QA V8");
console.log(`catalog active/published: ${rows.length}`);
console.log(`publishable photos:       ${publicPhotoRows.length}`);
console.log(`invalid/missing coords:   ${coordsBad.length}`);
console.log(`verified entry fees:      ${priceVerified.length}`);
console.log(`lodging public-photo:     ${lodgingPublic.length}/${lodging.length}`);
console.log(`critical attraction FAIL: ${missingCritical.length}`);
console.log(`critical lodging FAIL:    ${missingLodging.length}`);
console.log(`events DB/expected:       ${eventAudit.dbCount}/${eventAudit.expectedCount ?? "n/a"}`);
console.log(`event field mismatches:   ${eventAudit.fieldMismatches.length}`);
console.log(`broad date events:        ${eventAudit.broadDates}`);
console.log("");
console.log(`JSON: ${jsonPath}`);
console.log(`MD:   ${mdPath}`);
console.log(`HTML: ${htmlPath}`);
