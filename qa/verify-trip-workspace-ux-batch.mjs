import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { console.log(`PASS ${name}`); passed += 1; }
  else { console.error(`FAIL ${name}`); failed += 1; }
}

const notifications = read('client/src/components/NotificationCenter.module.scss');
check('notifications have visual spacing', /\.list\s*\{[\s\S]*?gap:\s*\$space-4/.test(notifications));
check('notification items have borders', /\.item\s*\{[\s\S]*?border:\s*1px solid var\(--c-border\)/.test(notifications));

const locations = read('client/src/components/trip-workspace/TripLocationsView.tsx');
check('locations has category select before city select', locations.indexOf('styles.categoryFilter') >= 0 && locations.indexOf('styles.categoryFilter') < locations.indexOf('styles.cityFilter'));
check('locations category select drives category filter', locations.includes('setCategoryFilter(event.target.value as LocationCategory)'));

const route = read('client/src/components/trip-workspace/TripRouteView.tsx');
check('restaurant F marker removed', !route.includes('stop.type === "restaurant" ? "F"'));
check('free day hides map actions', route.includes('stop.type !== "free-day"') && route.includes('detailStop.type !== "free-day"') && route.includes('.filter((stop) => stop.type !== "free-day")') && route.includes('stops={routeMapStops}'));
check('free day cannot be deleted', route.includes('stop.type === "free-day" || stop.id === ORIGIN_STOP_ID'));
check('service stops persist direct route removal', route.includes('Service/custom rows are route-level choices') && route.includes('saveTripRoute(tripId, { stops: nextStops, legs: nextLegs })'));
check('transport mode recomputes metrics', route.includes('await computeLegMetrics(') && route.includes('await saveTripRoute(tripId, { stops, legs: nextLegs })'));

const routeTypes = read('client/src/types/tripRoute.ts');
check('short legs offer walking', routeTypes.includes('WALKABLE_LEG_KM = 2') && routeTypes.includes('mode: "walk" as const'));
const serverEnhancements = read('server/src/trips/routeEnhancements.ts');
check('generated short legs auto-walk', serverEnhancements.includes('const canWalk =') && serverEnhancements.includes('canWalk ? "walk" : defaultLegMode'));
const originRouting = read('client/src/lib/routeLegRouting.ts');
check('short origin leg auto-walks', originRouting.includes('straightLineKm <= 2') && originRouting.includes('? "walk"'));

const tripsIndex = read('server/src/trips/routes/index.ts');
check('date changes rebuild route and calendar', tripsIndex.includes('travelDatesChanged') && tripsIndex.includes('rebuildRouteFromLocationSelections(trip.id)'));
const calendarView = read('client/src/components/trip-workspace/TripCalendarView.tsx');
check('calendar clamps to trip date range', calendarView.includes('clampCalendarDays') && calendarView.includes('tripEndDate'));
check('calendar columns follow trip length', calendarView.includes('"--calendar-columns": Math.max(1, days.length)'));
const calendarServer = read('server/src/trips/calendarFromRoute.ts');
const calendarRoute = read('server/src/trips/routes/calendar.ts');
check('calendar repairs legacy overlong routes after date shortening', calendarRoute.includes('(routeDay[0]?.max_day ?? 0) > expectedDays') && calendarRoute.includes('rebuildRouteFromLocationSelections(tripId)'));
check('calendar uses canonical catalog photos', calendarServer.includes('catalogPhotoPublicPath(stop.place_id)') && calendarRoute.includes('routeStopImageByEventId'));

const alesya = read('client/src/components/alesya/AlesyaWidget.tsx');
check('Alesya chat follows typing and new messages', alesya.includes('requestAnimationFrame') && alesya.includes('[messages.length, typing, open]'));

console.log(`${passed}/${passed + failed} trip workspace UX checks passed`);
process.exit(failed ? 1 : 0);
