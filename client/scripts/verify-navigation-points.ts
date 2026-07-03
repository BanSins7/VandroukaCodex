/**
 * Verify navigation-point resolution for car routes over large natural areas.
 *
 * Invariants:
 *   - Large-area POIs (forest/reserve/wetland/lake) MUST NOT be routed to
 *     their catalog centroid when only an approximate point exists.
 *   - Known large areas with vetted access points (Naliboki Forest,
 *     Sporovo Meadows) must either route to the access coordinate OR fall
 *     back to an access text-query; never the raw centroid, and always with
 *     a navigation warning.
 *   - Specific high-confidence landmarks (Navahrudak Castle) may route to
 *     their catalog coordinates with no warning.
 *   - For large areas with no access info, the car Google Maps URL must
 *     NOT contain the raw centroid `lat,lng` and MUST carry a warning.
 *   - Train/bus must NOT regress: large areas resolve to nearest
 *     city/help, never use coordinates as a station.
 *
 * Run: npx tsx scripts/verify-navigation-points.ts
 */
import { getBestNavigationPoint } from "../src/lib/navigationPoint";
import { resolveTransportSegmentAction } from "../src/lib/onboardingTransportLinks";
import type { CatalogLocation } from "../src/types/tripLocationsCatalog";
import type { TravelDates } from "../src/onboarding/onboardingTypes";

function cat(
  id: string,
  name: string,
  city: string,
  coords: [number, number],
  sourceCategory: string,
): CatalogLocation {
  return {
    id,
    nameKey: id,
    name,
    displayName: name,
    nameEn: name,
    description: "",
    descriptionKey: "",
    category: "nature",
    rating: 4.5,
    image: "",
    coordinates: coords,
    city,
    sourceCategory,
  } as CatalogLocation;
}

const POIS = {
  naliboki: cat(
    "naliboki-forest-volozhinskiy-rayon-minskaya-oblast",
    "Naliboki Forest",
    "Воложинский район",
    [53.8844, 26.4425], // catalog centroid (forest center)
    "forest",
  ),
  sporovo: cat(
    "sporovo-meadows-bereza-district-brestskaya-oblast",
    "Sporovo Meadows",
    "Bereza district",
    [52.4083, 25.5394], // catalog centroid (wetland center)
    "meadow",
  ),
  novogrudok: cat(
    "navahrudak-castle-novogrudok-grodnenskaya-oblast",
    "Navahrudak Castle",
    "Новогрудок",
    [53.5972, 25.8256],
    "castle",
  ),
  dzerzhinskaya: cat(
    "dzerzhinskaya-hara-dzerzhinsk-minskaya-oblast",
    "Dzerzhinskaya Hara",
    "Дзержинск",
    [53.6889, 27.1317],
    "hill",
  ),
};

const date = (d: string): TravelDates =>
  ({ startDate: d, endDate: d, departureDate: d, returnDate: null, flexibleDates: false }) as TravelDates;

let failures = 0;
let checks = 0;
const fail = (msg: string) => {
  failures += 1;
  console.log(`  ✗ ${msg}`);
};

function expect(cond: boolean, msg: string) {
  checks += 1;
  if (!cond) fail(msg);
}

// ── getBestNavigationPoint: large areas ─────────────────────────────────────
console.log("=== getBestNavigationPoint ===");

{
  console.log("\nNaliboki Forest (large area, vetted access)");
  const n = getBestNavigationPoint(POIS.naliboki);
  console.log(`  source=${n.source} confidence=${n.confidence} label=${n.label}`);
  console.log(`  endpoint=${JSON.stringify(n.endpoint)} warning=${n.warningKey ?? "∅"}`);
  // Must NOT use the raw centroid.
  expect(n.source !== "coordinates", `must not use "coordinates" source (got ${n.source})`);
  expect(n.confidence === "low", `expected low confidence, got ${n.confidence}`);
  expect(!!n.warningKey, "must carry a navigation warning");
  // The endpoint must NOT be the raw centroid lat,lng.
  if (n.endpoint.kind === "coords") {
    expect(
      !(Math.abs(n.endpoint.point.lat - 53.8844) < 0.001 && Math.abs(n.endpoint.point.lng - 26.4425) < 0.001),
      "must not route to the raw forest centroid",
    );
  }
}

{
  console.log("\nSporovo Meadows (large wetland, vetted access)");
  const n = getBestNavigationPoint(POIS.sporovo);
  console.log(`  source=${n.source} confidence=${n.confidence} label=${n.label}`);
  console.log(`  endpoint=${JSON.stringify(n.endpoint)} warning=${n.warningKey ?? "∅"}`);
  expect(n.source !== "coordinates", `must not use "coordinates" source (got ${n.source})`);
  expect(n.confidence === "low", `expected low confidence, got ${n.confidence}`);
  expect(!!n.warningKey, "must carry a navigation warning");
  if (n.endpoint.kind === "coords") {
    expect(
      !(Math.abs(n.endpoint.point.lat - 52.4083) < 0.001 && Math.abs(n.endpoint.point.lng - 25.5394) < 0.001),
      "must not route to the raw wetland centroid",
    );
  }
}

{
  console.log("\nNavahrudak Castle (specific landmark, high confidence)");
  const n = getBestNavigationPoint(POIS.novogrudok);
  console.log(`  source=${n.source} confidence=${n.confidence} label=${n.label}`);
  console.log(`  endpoint=${JSON.stringify(n.endpoint)} warning=${n.warningKey ?? "∅"}`);
  expect(n.source === "parking", `expected "parking" source, got ${n.source}`);
  expect(n.confidence === "high", `expected high confidence, got ${n.confidence}`);
  expect(!n.warningKey, "specific landmark should not carry a warning");
  expect(n.endpoint.kind === "coords", "landmark endpoint must be coordinates");
}

{
  console.log("\nDzerzhinskaya Hara (hill viewpoint, no vetted entry)");
  const n = getBestNavigationPoint(POIS.dzerzhinskaya);
  console.log(`  source=${n.source} confidence=${n.confidence} label=${n.label}`);
  console.log(`  endpoint=${JSON.stringify(n.endpoint)} warning=${n.warningKey ?? "∅"}`);
  // Hill/viewpoint is treated as exact landmark → may use catalog coords,
  // but confidence should not be falsely "verified".
  expect(n.confidence !== "verified", "must not claim verified confidence");
}

// ── resolveTransportSegmentAction (car mode) ────────────────────────────────
console.log("\n=== resolveTransportSegmentAction (car) ===");

{
  console.log("\nCar: Dzerzhinskaya Hara → Naliboki Forest");
  const action = resolveTransportSegmentAction("car", POIS.dzerzhinskaya, POIS.naliboki, date("2026-07-15"), "en");
  console.log(`  actionType=${action.actionType} actionUrl=${action.actionUrl ?? "∅"}`);
  console.log(`  navWarning=${action.navWarningKey ?? "∅"} navPointType=${action.navPointType ?? "∅"}`);
  expect(!!action.actionUrl, "car route must produce a link");
  expect(/google\.com\/maps\/dir\//.test(action.actionUrl ?? ""), "URL must be google.com/maps/dir/");
  // URL must NOT contain the raw Naliboki centroid.
  expect(!/53\.8844/.test(action.actionUrl ?? ""), "URL must not route to Naliboki centroid lat");
  expect(!!action.navWarningKey, "must carry navigation warning (large area destination)");
}

{
  console.log("\nCar: Naliboki Forest → Novogrudok Castle");
  const action = resolveTransportSegmentAction("car", POIS.naliboki, POIS.novogrudok, date("2026-07-15"), "en");
  console.log(`  actionType=${action.actionType} actionUrl=${action.actionUrl ?? "∅"}`);
  console.log(`  navWarning=${action.navWarningKey ?? "∅"} navPointType=${action.navPointType ?? "∅"}`);
  expect(!!action.actionUrl, "car route must produce a link");
  // URL must NOT contain the raw Naliboki centroid.
  expect(!/53\.8844/.test(action.actionUrl ?? ""), "URL must not originate from Naliboki centroid lat");
}

{
  console.log("\nCar: Novogrudok Castle → Sporovo Meadows");
  const action = resolveTransportSegmentAction("car", POIS.novogrudok, POIS.sporovo, date("2026-07-15"), "en");
  console.log(`  actionType=${action.actionType} actionUrl=${action.actionUrl ?? "∅"}`);
  console.log(`  navWarning=${action.navWarningKey ?? "∅"} navPointType=${action.navPointType ?? "∅"}`);
  expect(!!action.actionUrl, "car route must produce a link");
  expect(!/52\.4083/.test(action.actionUrl ?? ""), "URL must not route to Sporovo wetland centroid lat");
  expect(!!action.navWarningKey, "must carry navigation warning (large area destination)");
}

// ── Train/bus regression: large areas must NOT become Yandex stations ────────
console.log("\n=== Train/Bus regression ===");

{
  console.log("\nBus: Naliboki Forest → Sporovo Meadows (intercity large areas)");
  const action = resolveTransportSegmentAction("bus", POIS.naliboki, POIS.sporovo, date("2026-07-15"), "en");
  console.log(`  actionType=${action.actionType} actionUrl=${action.actionUrl ?? "∅"}`);
  // Must resolve to nearest city/help, never use coordinates as a station.
  expect(action.actionType !== "schedule" || /rasp\.yandex\.by\/bus\//.test(action.actionUrl ?? ""), "bus schedule must use Yandex slugs, not coordinates");
  if (action.actionUrl) {
    expect(!/53\.8844/.test(action.actionUrl), "bus URL must not embed Naliboki centroid");
    expect(!/52\.4083/.test(action.actionUrl), "bus URL must not embed Sporovo centroid");
  }
}

console.log(
  failures === 0
    ? `\n✅ All ${checks} navigation-point checks passed.`
    : `\n❌ ${failures} failure(s) across ${checks} check(s).`,
);
if (failures > 0) process.exit(1);
