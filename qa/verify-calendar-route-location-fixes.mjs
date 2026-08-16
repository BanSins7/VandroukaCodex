import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, ok) => { checks.push([name, Boolean(ok)]); console.log(`${ok ? "PASS" : "FAIL"} ${name}`); };

const route = read("client/src/components/trip-workspace/TripRouteView.tsx");
const calendar = read("client/src/components/trip-workspace/TripCalendarView.tsx");
const picker = read("client/src/components/trip-workspace/CalendarPointPickerMap.tsx");
const locations = read("client/src/components/trip-workspace/TripLocationsView.tsx");
const calendarServer = read("server/src/trips/calendarFromRoute.ts");
const calendarRoute = read("server/src/trips/routes/calendar.ts");
const enhancements = read("server/src/trips/routeEnhancements.ts");

check("free-day is not emitted as calendar event", calendarServer.includes('if (stop.stop_type === "free-day") continue'));
check("free-day-connected transport is not emitted in calendar", calendarServer.includes('fromStop.stop_type === "free-day" || toStop.stop_type === "free-day"'));
check("legacy free-day calendar records are hidden", calendarRoute.includes("hiddenEventIds") && calendarRoute.includes("freeDayStopIds"));
check("local calendar fallback skips free-day", calendar.includes('if (stop.type === "free-day") continue'));
check("free-day overflow menu is hidden", route.includes('{stop.type !== "free-day" && (') && route.includes("<MoreHorizontal size={16}"));
check("free-day edit-time action is guarded", route.includes('{menuStop.type !== "free-day" && (') && route.includes('openEditTime(menuStop)'));
check("free-day copy is shortened", enhancements.includes('name: "День свободен: уменьшите даты поездки"'));
check("existing free-day routes get client-side short copy", route.includes('tripWorkspace.route.freeDayTitle') && route.includes('tripWorkspace.route.freeDayDescription'));
check("calendar stored photos use public backend API base", calendar.includes("resolveCalendarImageSrc") && calendar.includes("getPublicApiBase"));
check("location grid deduplicates physical places", locations.includes("dedupedCatalogLocations") && locations.includes("toFixed(3)"));
check("manual calendar route points require map selection", calendar.includes("addEventMapStep") && calendar.includes("addEventCoordinates"));
check("manual route stop uses picked coordinates", calendar.includes("coordinates: pickedCoordinates"));
check("calendar point picker reacts to map clicks", picker.includes("useMapEvents") && picker.includes("onSelect([event.latlng.lat, event.latlng.lng])"));
check("calendar point picker fits current route bounds", picker.includes("map.fitBounds") && calendar.includes("routePickerCoordinates"));
check("lucide Map no longer shadows native Map", route.includes("Map as MapIcon") && route.includes("new Map(currentLegs.map"));

const failed = checks.filter(([, ok]) => !ok);
console.log(`${checks.length - failed.length}/${checks.length} calendar/route/location checks passed`);
if (failed.length) process.exit(1);
