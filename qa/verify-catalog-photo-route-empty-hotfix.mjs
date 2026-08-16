import fs from 'node:fs';

const checks = [];
const read = (path) => fs.readFileSync(path, 'utf8');
const check = (name, ok) => checks.push({ name, ok: Boolean(ok) });

const catalog = read('client/src/components/screens/CatalogScreenClient.tsx');
const tripLocations = read('client/src/components/trip-workspace/TripLocationsView.tsx');
const catalogHook = read('client/src/hooks/useTripWorkspaceSections.ts');
const guestClient = read('client/src/components/guest-planner/GuestPlannerClient.tsx');
const guestServer = read('server/src/guestPlanner/service.ts');
const catalogServer = read('server/src/trips/routes/locations.ts');
const onboardingCatalog = read('client/src/lib/catalogLocations.ts');
const onboardingApi = read('client/src/app/api/ai/onboarding-route/route.ts');
const alesyaBuilder = read('client/src/lib/alesyaWidgetBuilder.ts');
const alesyaCards = read('client/src/components/trip-workspace/chat/AlesyaMessageCards.tsx');
const route = read('client/src/components/trip-workspace/TripRouteView.tsx');
const routeStyles = read('client/src/components/trip-workspace/TripRouteView.module.scss');

check('public catalog requests photo-only rows', catalog.includes('withPhoto: "1"'));
check('public catalog hides cards after missing/broken photo', catalog.includes('if (!item.image || !item.photo || photoFailed) return null'));
check('public catalog no longer renders unknown-price fallback on cards', !catalog.includes('compactSourcePrice(item.priceDetails) ?? t("catalog.unknownPrice")'));
check('trip Locations requests photo-only rows', catalogHook.includes('params.set("withPhoto", "1")'));
check('trip Locations filters publishable-photo entries defensively', tripLocations.includes('Boolean(place.image && place.photo)'));
check('trip Locations suppresses unknown price chip', !tripLocations.includes(': t("tripWorkspace.locations.unknownPrice")'));
check('guest planner catalog SQL requires publishable photo', guestServer.includes('GUEST_PUBLISHABLE_PHOTO_SQL'));
check('guest planner card suppresses unknown price label', !guestClient.includes('guestPlanner.places.feeUnknown'));
check('onboarding catalog suggestions require photos', (onboardingCatalog.match(/withPhoto/g) ?? []).length >= 2 && (onboardingApi.match(/withPhoto/g) ?? []).length >= 2);
check('catalog-backed Alesya browse cards request photos', alesyaBuilder.includes('params.set("withPhoto", "1")'));
check('Alesya card UI suppresses unverified price wording', alesyaCards.includes('function visiblePrice('));
check('free-day route stops remain protected from removal', route.includes('stop.type === "free-day" || stop.id === ORIGIN_STOP_ID'));
check('service route stops can be removed without deleting catalog selections', route.includes('Service/custom rows are route-level choices') && route.includes('menuStop.type !== "free-day"'));
check('empty route hides route-level external map action', route.includes('stops.length > 0 && allMapExportStops.length >= 2'));
check('empty route uses compact dedicated state', route.includes('styles.emptyRouteState') && routeStyles.includes('.emptyRouteState'));
check('origin timeline card is hidden when there are no real stops', route.includes('{originStop && stops.length > 0 && ('));
check('server catalog supports withPhoto filter', catalogServer.includes('if (withPhoto) conditions.push(PUBLISHABLE_PHOTO_SQL)'));

let passed = 0;
for (const item of checks) {
  if (item.ok) {
    passed += 1;
    console.log(`PASS ${item.name}`);
  } else {
    console.error(`FAIL ${item.name}`);
  }
}
console.log(`${passed}/${checks.length} catalog/photo/route hotfix checks passed`);
if (passed !== checks.length) process.exit(1);
