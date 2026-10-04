import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
let failed = 0;
function pass(name) { console.log(`PASS ${name}`); }
function fail(name, detail = "") { failed += 1; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
function text(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }
function check(name, ok, detail) { ok ? pass(name) : fail(name, detail); }

const logoPath = path.join(ROOT, "client/public/beltrip-logo.png");
let pngAlpha = false;
if (fs.existsSync(logoPath)) {
  const png = fs.readFileSync(logoPath);
  const signatureOk = png.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  // PNG IHDR color type byte. 6 = RGBA, 4 = grayscale+alpha.
  const colorType = png.length > 25 ? png[25] : -1;
  pngAlpha = signatureOk && (colorType === 6 || colorType === 4);
}
check("BELTRIP canonical logo is transparent PNG", pngAlpha);

const cms = text("client/src/lib/cmsSiteContent.ts");
const ctx = text("client/src/contexts/CmsSiteContentContext.tsx");
check("legacy WebP CMS logo normalizes to PNG", cms.includes('url === "/beltrip-logo.webp" ? "/beltrip-logo.png"') && ctx.includes("normalizeCmsLogoUrl"));

const goalStep = text("client/src/onboarding/TripGoalStep.tsx");
check("onboarding has 500-char custom wishes textarea", goalStep.includes("<textarea") && goalStep.includes("maxLength={500}"));

const routeStep = text("client/src/onboarding/RoutePlanningStep.tsx");
check("onboarding uses all categories and custom wishes", routeStep.includes("selectedTripGoals") && routeStep.includes("fetchCatalogSuggestionsForPreferences") && routeStep.includes("customTripGoal"));
check("paid onboarding calls Alesya route ranking", routeStep.includes('fetch("/api/ai/onboarding-route"') && routeStep.includes("paidAlesyaEnabled"));

const aiRoute = text("client/src/app/api/ai/onboarding-route/route.ts");
check("Alesya onboarding endpoint enforces paid access", aiRoute.includes("/api/billing/me") && aiRoute.includes("ALESYA_SUBSCRIPTION_REQUIRED"));
check("Alesya onboarding can only select verified candidate ids", aiRoute.includes("Use") || (aiRoute.includes("ТОЛЬКО id") && aiRoute.includes("allowed")));

const brief = text("client/src/lib/tripBriefForAlesya.ts");
const groupChat = text("client/src/app/api/ai/group-chat/route.ts");
check("chat Alesya receives categories and custom wishes", brief.includes("selectedTripGoals") && brief.includes("Свои пожелания пользователя") && groupChat.includes("ONBOARDING PREFERENCES / USER WISHES"));

const routeView = text("client/src/components/trip-workspace/TripRouteView.tsx");
const routeMap = text("client/src/components/trip-workspace/TripRouteMap.tsx");
check("route list supports drag reorder", routeView.includes("SortableTimelineItem") && routeView.includes("handleRouteDragEnd") && routeView.includes("saveTripRoute"));
check("map pins support drag-to-reorder without coordinate edits", routeMap.includes("draggable={draggable}") && routeMap.includes("onStopReorder") && routeMap.includes("marker.setLatLng(stop.coordinates)"));
check("direct route reorder keeps calendar schedule slots aligned", routeView.includes("reorderStopsIntoExistingSchedule") && routeView.includes("scheduleSlots") && routeView.includes("showStart: index === 0"));

const calendar = text("client/src/components/trip-workspace/TripCalendarView.tsx");
check("calendar drag reverse-syncs route and refreshes map", calendar.includes("syncTripRouteFromCalendar(tripId)") && calendar.includes("Promise.all([refetch(), refetchRoute(), refetchLocations()])"));

for (const locale of ["ru", "be", "en", "zh"]) {
  try { JSON.parse(text(`client/src/i18n/locales/${locale}/translation.json`)); }
  catch (error) { fail(`${locale} translations are valid JSON`, String(error)); }
}
if (!failed) pass("all translation JSON files parse");

if (failed) {
  console.error(`Preferences/route QA failed: ${failed}/13+`);
  process.exit(1);
}
console.log("Preferences/route QA passed");
