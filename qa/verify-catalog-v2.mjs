import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;

function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function check(name, condition, detail = "") {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
function has(text, value) { return text.includes(value); }

const migration = read("server/migrations/052_catalog_v2_taxonomy_sources_photos.sql");
check("migration is additive: no DROP", !/\bDROP\b/i.test(migration));
check("migration relies on runner transaction: no BEGIN/COMMIT", !/\b(?:BEGIN|COMMIT)\b/i.test(migration));
for (const column of ["theme_tags", "aliases", "unesco_status", "protected_area_tags", "alesya_enabled", "catalog_version"]) {
  check(`migration adds ${column}`, new RegExp(`ADD COLUMN IF NOT EXISTS\\s+${column}\\b`, "i").test(migration));
}
for (const table of ["location_catalog_import_runs", "location_catalog_change_history", "location_catalog_sources", "location_catalog_photo_candidates", "location_catalog_photo_history"]) {
  check(`migration creates ${table}`, has(migration, `CREATE TABLE IF NOT EXISTS public.${table}`));
}
check("photo history can represent the pre-v2 no-photo state", has(migration, "had_stored_photo boolean") && /webp bytea[,\s]/.test(migration) && has(migration, "legacy_image text"));

const contracts = read("server/src/catalog/contracts.ts");
for (const tag of ["sightseeing", "unesco-world-heritage", "unesco-tentative", "unesco-intangible", "eco-tourism", "religious-tourism", "ethno-tourism", "military-history", "gastronomic-tourism", "active-tourism", "national-park", "nature-reserve", "zakaznik", "ramsar", "biosphere"]) {
  check(`stable theme tag ${tag}`, has(contracts, `"${tag}"`));
}
check("Pexels license is allowlisted", has(contracts, '"pexels-license"'));

const registry = read("server/src/catalog/belarusByRegistry.ts");
for (const key of ["mir-castle", "nesvizh-residence", "belovezhskaya-pushcha", "struve-tupischki", "struve-lopati", "struve-ossownitza", "struve-tchekutsk", "struve-leskowitschi"]) {
  check(`official registry includes ${key}`, has(registry, `"${key}"`));
}
for (const key of ["braslav-lakes-national-park", "narachansky-national-park", "pripyatsky-national-park", "berezinsky-biosphere-reserve", "polesie-radiation-reserve"]) {
  check(`protected coverage includes ${key}`, has(registry, `"${key}"`));
}
check("Belovezhskaya Pushcha has national-park taxonomy", /belovezhskaya-pushcha[\s\S]{0,700}national-park/.test(registry));
check("registry source covers official tourism taxonomy", ["heritage", "sightseeing", "eco", "religious", "ethno", "military", "culinary", "active"].every((key) => new RegExp(`${key}:\\s*\"https://www\\.belarus\\.by/ru/travel/`).test(registry)));

for (const id of [
  "mir-castle-mir-grodnenskaya-oblast",
  "nesvizh-palace-nesvizh-minskaya-oblast",
  "pripyatsky-national-park-visitor-centre-lyaskovichi",
  "silichi-ski-centre-logoyskiy-rayon-minskaya-oblast",
  "navahrudak-castle-novogrudok-grodnenskaya-oblast",
  "lyubcha-castle-lyubcha-grodnenskaya-oblast",
  "gomel-palace-and-park-ensemble-gomel",
  "dudutki-ethnographic-museum-ptich-minskaya-oblast",
]) {
  check(`reviewed legacy identity mapping includes ${id}`, has(registry, `"${id}"`));
}
for (const url of [
  "https://www.npp.by/",
  "https://zhlobin-museum.by/memorial",
  "https://silichy.by/",
  "https://parksula.by/",
  "https://lubcza.by/",
  "https://www.palacegomel.by/",
  "https://dudutki.by/",
]) {
  check(`curated object source includes ${url}`, has(registry, `"${url}"`));
}
check("Krasny Bereg memorial keeps nearby estate identities distinct", has(registry, 'nearbyDistinctCatalogIds: ["krasny-bereg-estate-krasnyy-bereg-gomelskaya-oblast", "red-bereg-palace-red-bereg-gomelskaya-oblast"]'));
for (const key of ["nesvizh-residence", "pripyatsky-national-park", "krasny-bereg", "silichi", "sula", "navahrudak-castle", "lubcha-castle", "gomel-palace", "dudutki"]) {
  const start = registry.indexOf(`"${key}"`);
  const block = start >= 0 ? registry.slice(start, start + 2200) : "";
  check(`review resolution has complete draft-safe metadata for ${key}`, start >= 0 && has(block, "coordinates:") && has(block, "description:") && has(block, "publishIfNew: true"));
}

const importer = read("server/src/catalog/belarusBy.ts");
check("new imported locations are always draft", has(importer, "'draft',$13"));
check("new imported locations are always inactive", /\$7,\$8,false,\$9/.test(importer));
check("import snapshots changes", has(importer, "location_catalog_change_history"));
check("import keeps internal source provenance", has(importer, "location_catalog_sources"));
check("import does not mass-classify the existing catalog", !has(importer, "inferCatalogThemeTags") && !has(importer, "inferProtectedAreaTags") && !has(importer, "for (const existing of rows)"));
check("import taxonomy comes only from curated registry entries", has(importer, "unionStrings(row.theme_tags, entry.themeTags)") && has(importer, "unionStrings(row.protected_area_tags, entry.protectedAreaTags)"));
check("ambiguous matches are review-only", has(importer, "automatic fuzzy/proximity selection is disabled") && has(importer, 'kind: "review"'));
check("reviewed canonical IDs are explicit and location-checked", has(importer, "entry.preferredCatalogIds") && has(importer, 'confidence: "reviewed-id"') && has(importer, "locationConflict(entry, row)"));
check("reviewed-ID entries reject unreviewed exact substitutes", has(importer, "reviewed canonical id is absent; exact candidates outside the reviewed id set require manual confirmation"));
check("proximity is create-blocker only, never auto-match", has(importer, "STRICT_NEARBY_CREATE_GUARD_KM") && has(importer, "nearbyCreateBlockers") && has(importer, "proximity is a create blocker only and never an automatic match"));
check("known distinct nearby identities can be excluded from create blocking", has(importer, "entry.nearbyDistinctCatalogIds") && has(importer, "allowedDistinct.has(row.id)"));
check("import plans before writing and has change limits", has(importer, "plannedUpdates.length > maxAutoUpdates") && has(importer, "plannedCreates.length > maxAutoCreates") && has(importer, "plannedUpdates.length > registry.length"));
check("import writes are atomic", has(importer, "await withTransaction(async (client) =>") && has(importer, "transaction aborted"));
check("source provenance is insert-only for reversible imports", /ON CONFLICT \(catalog_id, source_url\) DO NOTHING/.test(importer));

const importCli = read("server/scripts/importBelarusByCatalog.ts");
check("Belarus.by CLI defaults to preview-only", has(importCli, "dryRun: !apply") && has(importCli, 'flag("--apply")'));
check("Belarus.by CLI exposes explicit safety override", has(importCli, 'flag("--allow-large-change")') && has(importCli, 'positiveIntFlag("--max-auto-updates")'));

const rollback = read("server/scripts/rollbackBelarusByCatalog.ts");
check("Belarus.by rollback restores taxonomy snapshot", has(rollback, "before_json") && has(rollback, "theme_tags=$2::text[]"));
check("Belarus.by rollback deletes only untouched draft creates", has(rollback, "canonicalJson(current) !== canonicalJson(change.after_json)") && has(rollback, "source_reference LIKE 'belarus-by-registry:%'") && has(rollback, "content_status='draft'") && has(rollback, "is_active=false"));
check("Belarus.by rollback preserves post-import manual taxonomy edits", has(rollback, "MUTATED_FIELDS") && has(rollback, "fieldsMatch(current, after, MUTATED_FIELDS)") && has(rollback, "rollback-conflict"));
check("Belarus.by rollback preserves provenance for conflict rows", has(rollback, "NOT (catalog_id = ANY($2::text[]))"));

const photos = read("server/src/catalog/photoCandidates.ts");
for (const provider of ["wikimedia", "openverse", "pexels", "unsplash"]) check(`photo provider ${provider}`, has(photos, `${provider}:`));
check("Wikimedia reads per-file rights metadata", has(photos, "LicenseShortName|LicenseUrl|AttributionRequired") && /provider:\s*"wikimedia"[\s\S]{0,900}rightsVerified:\s*true/.test(photos));
check("Openverse is not auto-rights-verified", /provider:\s*"openverse"[\s\S]{0,900}rightsVerified:\s*false/.test(photos));
check("Openverse approval requires explicit confirmation", has(photos, "if (!options.confirmRights)") && has(photos, "Openverse candidate requires manual verification"));
check("CC BY candidates require a real creator", has(photos, "licenseRequiresCreator") && has(photos, "missing the creator required for attribution"));
check("Unsplash stored-copy approval is blocked", has(photos, 'candidate.provider === "unsplash"') && has(photos, "API requires hotlinking"));
check("candidate approval uses stored photo pipeline", has(photos, "importCatalogPhotoFromUrl"));
check("approved photo legacy pointer uses BELTRIP stored-photo route", has(photos, "catalogPhotoPublicPath(catalogId)"));

const storedPhotos = read("server/src/catalog/photos.ts");
check("replacing photo archives prior stored WebP", has(storedPhotos, "location_catalog_photo_history") && has(storedPhotos, "photo-replaced"));
check("photo rollback restores latest archived WebP", has(storedPhotos, "restoreLatestCatalogPhoto") && has(storedPhotos, "rollback-displaced"));
check("photo rollback can remove a first-ever stored photo", has(storedPhotos, "had_stored_photo") && has(storedPhotos, "DELETE FROM location_catalog_photos WHERE catalog_id=$1"));
check("photo rollback restores legacy photo metadata exactly", has(storedPhotos, "legacy_photo_source_url") && has(storedPhotos, "legacy_photo_approved"));
check("photo download retains SSRF/IP pinning", has(storedPhotos, "resolvePublicAddress") && has(storedPhotos, "requestPinnedImage") && has(storedPhotos, "MAX_REDIRECTS"));

const publicApi = read("server/src/trips/routes/locations.ts");
check("public catalog supports theme filter", has(publicApi, "req.query.theme") && has(publicApi, "lc.theme_tags &&"));
check("public catalog exposes theme-derived UNESCO taxonomy", has(publicApi, "themeTags: r.theme_tags") && has(publicApi, "unescoStatus: (r.unesco_status") && has(publicApi, "r.theme_tags ?? []"));
check("public catalog does not serialize raw source tags", !/sourceTags\s*:/.test(publicApi));
check("public catalog suppresses belarus.travel URLs", has(publicApi, "publicNonBelarusTravelUrl") && has(publicApi, 'host === "belarus.travel"'));

const indexer = read("server/src/rag/indexer.ts");
check("RAG indexes aliases/themes", has(indexer, "Другие названия:") && has(indexer, "Темы:"));
check("RAG requires alesya_enabled", has(indexer, "alesya_enabled = true"));
check("RAG text does not print source URLs", !has(indexer, "Публичный источник записи:") && !has(indexer, "Источник фото:"));

const routePlaces = read("server/src/rag/routePlaces.ts");
check("Alesya retrieval requires alesya_enabled", (routePlaces.match(/alesya_enabled = true/g) ?? []).length >= 3);
check("Alesya has UNESCO/eco/religious theme boosts", has(routePlaces, 'tags: ["unesco-world-heritage"') && has(routePlaces, '"eco-tourism"') && has(routePlaces, '"religious-tourism"'));

const widget = read("client/src/lib/alesyaWidgetBuilder.ts");
check("Alesya catalog widget sends theme parameter", has(widget, 'params.set("theme"'));
check("Alesya detects UNESCO aggregate themes", has(widget, '"unesco-world-heritage", "unesco-tentative", "unesco-intangible"'));

const catalogUi = read("client/src/components/screens/CatalogScreenClient.tsx");
const ruLocale = JSON.parse(read("client/src/i18n/locales/ru/translation.json"));
check("public catalog has thematic collection filter", has(catalogUi, 't("catalog.collectionFilter")') && has(catalogUi, "themeCollections") && ruLocale.catalog?.collectionFilter === "Тематическая коллекция");
check("public catalog has separate Belarus sights and UNESCO collections", /value:\s*"sightseeing"/.test(catalogUi) && /value:\s*"unesco"/.test(catalogUi) && ruLocale.catalog?.collections?.sightseeing === "Достопримечательности Беларуси" && ruLocale.catalog?.collections?.unesco === "ЮНЕСКО");
check("public catalog requests theme API filter", has(catalogUi, 'params.set("theme", themeQuery)'));

const resourceBrowser = read("client/src/payload/components/ResourceBrowser.tsx");
check("admin catalog edits taxonomy", ["theme_tags", "aliases", "unesco_status", "protected_area_tags", "alesya_enabled"].every((value) => has(resourceBrowser, value)));
check("admin catalog has photo discovery", has(resourceBrowser, "CatalogPhotoCandidatesPanel") && has(resourceBrowser, "Найти фото"));
check("admin requires explicit Openverse rights confirmation", has(resourceBrowser, "Проверил права — использовать") && has(resourceBrowser, "confirmRights"));
check("admin offers photo rollback", has(resourceBrowser, "Откатить фото"));

for (const rel of [
  "client/src/app/api/admin/content/catalog/[id]/photo-candidates/route.ts",
  "client/src/app/api/admin/content/catalog/[id]/photo-candidates/[candidateId]/route.ts",
  "client/src/app/api/admin/content/catalog/[id]/photo-rollback/route.ts",
]) check(`admin proxy exists: ${rel}`, fs.existsSync(path.join(root, rel)));

const guest = read("client/src/components/guest-planner/GuestPlannerClient.tsx");
check("guest planner no longer renders sourceUrl", !/place\.sourceUrl/.test(guest));
const trip = read("client/src/components/trip-workspace/TripLocationsView.tsx");
check("trip locations do not link rating source", !/ratingMeta\?\.sourceUrl|ratingMeta\.sourceUrl/.test(trip));

const packageJson = JSON.parse(read("server/package.json"));
check("package exposes Belarus.by import", Boolean(packageJson.scripts?.["catalog:import:belarus-by"]));
check("package exposes Belarus.by rollback", Boolean(packageJson.scripts?.["catalog:rollback:belarus-by"]));
check("package exposes batch photo candidate search", Boolean(packageJson.scripts?.["catalog:photos:candidates"]));
const batchPhotoSearch = read("server/scripts/searchCatalogPhotoCandidates.ts");
check("batch photo candidate search supports deterministic paging", has(batchPhotoSearch, 'nonNegativeIntFlag("--offset"') && has(batchPhotoSearch, "LIMIT $1 OFFSET $2"));

console.log(`\nCatalog 2.0 static QA: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
