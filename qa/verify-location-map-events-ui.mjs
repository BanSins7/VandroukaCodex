import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const json = (file) => JSON.parse(read(file));
const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check("locations has list/map selector instead of old title copy", () => {
  const src = read("client/src/components/trip-workspace/TripLocationsView.tsx");
  return src.includes('value={viewMode}')
    && src.includes('value="list"')
    && src.includes('value="map"')
    && !src.includes('tripWorkspace.locations.title')
    && !src.includes('tripWorkspace.locations.subtitle');
});

check("map loads every filtered catalog page without photo-only restriction", () => {
  const src = read("client/src/components/trip-workspace/TripLocationsView.tsx");
  return src.includes("const MAP_PAGE_SIZE = 100")
    && src.includes("buildCatalogParams(1, MAP_PAGE_SIZE, false)")
    && src.includes("totalPagesForMap")
    && src.includes("Promise.all")
    && src.includes("/locations/catalog?");
});

check("map renders filtered database places and refits to them", () => {
  const src = read("client/src/components/trip-workspace/TripLocationsCatalogMap.tsx");
  return src.includes("CircleMarker")
    && src.includes("FitFilteredPlaces")
    && src.includes("places.map")
    && src.includes("CARTO_VOYAGER_TILE_URL");
});

check("estimate route export no longer includes per-point start time", () => {
  const src = read("client/src/lib/pdfExport.ts");
  return src.includes('const pointHeaders = ["Nr", "Название", "Описание", "Категория", "Стоимость (BYN)"]')
    && !src.includes('i + 1, p.name, p.description, p.category, p.estimatedTime')
    && !src.includes('point.estimatedTime || "—"');
});

check("discussion copy is renamed to chat", () => {
  const ru = json("client/src/i18n/locales/ru/translation.json");
  return ru.tripWorkspace?.nav?.chat === "Чат"
    && ru.tripWorkspace?.chat?.title === "Групповой чат";
});

check("fuel activity copy is renamed to other", () => {
  const ru = json("client/src/i18n/locales/ru/translation.json");
  return ru.tripWorkspace?.calendar?.types?.fuel === "Прочее"
    && ru.tripWorkspace?.calendar?.tags?.fuel === "Прочее";
});

check("events is available from the app sidebar", () => {
  const nav = read("client/src/lib/navigation.ts");
  return nav.includes('| "events"')
    && nav.includes('label: "nav.events"')
    && nav.includes('events:    "/dashboard/events"');
});

check("dashboard events reuses curated landing calendar data", () => {
  const src = read("client/src/components/screens/DashboardEventsScreen.tsx");
  const route = read("client/src/app/(app)/dashboard/events/page.tsx");
  return src.includes("useCmsEvents(allEvents)")
    && src.includes("useLandingCalendar")
    && src.includes("eventsForCalendarSelection")
    && route.includes("DashboardEventsScreen");
});

check("all locale files contain new map/events labels and remain valid JSON", () => {
  for (const locale of ["ru", "en", "be", "zh"]) {
    const data = json(`client/src/i18n/locales/${locale}/translation.json`);
    if (!data.nav?.events || !data.tripWorkspace?.locations?.viewList || !data.tripWorkspace?.locations?.viewMap || !data.events?.dashboardTitle) {
      return false;
    }
  }
  return true;
});

let failed = 0;
for (const [name, fn] of checks) {
  let ok = false;
  try { ok = Boolean(fn()); } catch { ok = false; }
  if (ok) console.log(`PASS ${name}`);
  else { console.error(`FAIL ${name}`); failed += 1; }
}

if (failed) {
  console.error(`Location/map/events QA failed: ${failed}/${checks.length}`);
  process.exit(1);
}
console.log(`Location/map/events QA passed: ${checks.length}/${checks.length}`);
