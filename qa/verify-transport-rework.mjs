import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const check = (label, condition) => {
  assert.ok(condition, label);
  console.log(`PASS ${label}`);
};

const clientEstimator = read("client/src/lib/transportEstimator.ts");
check("client ETA has distinct car/bus/transit models", clientEstimator.includes('source: "local-road-model"') && clientEstimator.includes('source: "local-bus-model"') && clientEstimator.includes('source: "local-transit-model"'));
check("client ETA has Belarus rail graph plus fallback", clientEstimator.includes("RAIL_NODES") && clientEstimator.includes("railShortestPath") && clientEstimator.includes('source: "local-rail-graph"') && clientEstimator.includes('source: "local-rail-model"'));
check("bus ETA is not identical to car ETA", clientEstimator.includes("carMinutes * 1.18") && clientEstimator.includes("busStopOverhead"));

const routeLegRouting = read("client/src/lib/routeLegRouting.ts");
check("route display ETA uses local estimator", routeLegRouting.includes("estimateTransportMetrics") && !routeLegRouting.includes("calculateLegSegmentRoute"));
check("route display marks ETA approximate", routeLegRouting.includes('duration: `≈${formatRouteDuration'));

const tripDates = read("client/src/lib/tripTravelDates.ts");
check("generated route stop times depend on selected transport mode", tripDates.includes("transportMode: RouteLegMode") && tripDates.includes("estimateTransportMetrics") && tripDates.includes("travelMinutes(previous?.coordinates, point.coordinates, transportMode)"));

const clientRouteBuilder = read("client/src/lib/tripLocationRouteSync.ts");
check("client route builder persists local per-mode estimates", clientRouteBuilder.includes("estimateTransportMetrics") && clientRouteBuilder.includes("defaultLegMode") && !clientRouteBuilder.includes('mode === "drive"\n            ? (sameDay ? "≈30–90 мин"'));

const serverEstimator = read("server/src/trips/transportEstimator.ts");
check("server ETA mirrors distinct local transport models", serverEstimator.includes("estimateLocalTransportBetweenCoordinates") && serverEstimator.includes('source: "local-road-model"') && serverEstimator.includes('source: "local-bus-model"') && serverEstimator.includes('source: "local-rail-graph"'));

const serverRouteBuilder = read("server/src/trips/routeEnhancements.ts");
check("server-generated itinerary durations use local estimator", serverRouteBuilder.includes("estimateLocalTransportBetweenCoordinates") && serverRouteBuilder.includes("formatEstimatedLegDuration") && serverRouteBuilder.includes("scheduleAttractions(places, tripDays, defaultLegMode)"));

const routeApi = read("server/src/trips/routes/route.ts");
check("route PUT normalizes client leg metrics on server", routeApi.includes("stopMetaById") && routeApi.includes("estimateLocalTransportBetweenCoordinates") && routeApi.includes("formatEstimatedDuration"));

const routeFromCalendar = read("server/src/trips/routeFromCalendar.ts");
check("calendar reorder rebuilds ETA for new leg endpoints", routeFromCalendar.includes("stopMeta") && routeFromCalendar.includes("estimateLocalTransportBetweenCoordinates"));

const participantServer = read("server/src/trips/participantTransport.ts");
check("participant ETA no longer depends on schedule provider", participantServer.includes("calculateLocalLeg") && participantServer.includes("estimateParticipantLeg") && !participantServer.includes("fetchTransportBetween"));
check("OSRM is geometry-only for participant car/walk", participantServer.includes("OSRM is best-effort geometry only") && participantServer.includes("durationMinutes: estimate.durationMinutes") && participantServer.includes("distanceKm: estimate.distanceKm"));
check("participant destination supports geocoded city/place", participantServer.includes("destinationQuery") && participantServer.includes("resolveParticipantTravelPlace(input.plan.destinationQuery)"));
check("participant plan-level ETA represents outbound arrival only", participantServer.includes('const outboundLegs = legs.filter((leg) => leg.direction === "outbound")'));
check("manual participant transport cost is persisted", participantServer.includes("input.plan.estimatedCost ?? null") && participantServer.includes("estimated_cost = $17"));

const participantRoute = read("server/src/trips/routes/participantTransport.ts");
check("participant API accepts canonical arrival city and legacy stop id", participantRoute.includes("destinationQuery") && participantRoute.includes("destinationStopId") && participantRoute.includes("Arrival city is required"));
check("transport save immediately refreshes individual budget projection", participantRoute.includes("syncParticipantTransportCostsToBudget") && participantRoute.includes('type: "budget_updated"'));

const participantPanel = read("client/src/components/trip-workspace/ParticipantTransportPanel.tsx");
check("participant UI verifies free-form arrival place", participantPanel.includes("verifiedDestination") && participantPanel.includes("destinationQuery") && participantPanel.includes('verifyPlace("destination")'));
check("participant UI supports manual cost", participantPanel.includes("estimatedCost") && participantPanel.includes("participantTransport.costHelp"));
check("participant UI shows estimated arrival clock and return separately", participantPanel.includes("estimatedArrival") && participantPanel.includes("estimatedReturnArrival") && participantPanel.includes("returnDuration"));

const routeView = read("client/src/components/trip-workspace/TripRouteView.tsx");
check("authenticated route screen uses participant transport panel", routeView.includes("ParticipantTransportPanel") && routeView.includes("useParticipantTransport"));
check("legacy shared origin is guest-only", routeView.includes("if (!isGuest || !departure?.label?.trim()) return null"));
check("shared map receives participant plans", routeView.includes("participantPlans={participantSnapshot?.plans ?? []}"));

const tripContext = read("server/src/rag/tripContext.ts");
check("Alesya context includes participant travel plans", tripContext.includes("participant_travel_plans") && tripContext.includes("Транспорт участников"));
check("Alesya context marks requesting participant", tripContext.includes("[ТЕКУЩИЙ ПОЛЬЗОВАТЕЛЬ]") && tripContext.includes("currentUserId"));
check("Alesya separates participant transport from shared itinerary", tripContext.includes("не смешивать с переездами внутри поездки") && tripContext.includes("Переезды внутри поездки (ETA локальные"));
check("Alesya itinerary ETA is recomputed locally", tripContext.includes("estimateLocalTransportBetweenCoordinates") && tripContext.includes("источник ${estimate.source}"));

const ragClient = read("client/src/lib/ragContext.ts");
const groupChatAi = read("client/src/app/api/ai/group-chat/route.ts");
check("requesting user id reaches Alesya trip context", ragClient.includes("currentUserId") && groupChatAi.includes("currentUserId"));

for (const locale of ["ru", "en", "be", "zh"]) {
  const translations = JSON.parse(read(`client/src/i18n/locales/${locale}/translation.json`));
  check(`${locale} participant transport ETA/cost copy exists`, Boolean(
    translations.participantTransport?.destinationPlaceholder &&
    translations.participantTransport?.localEstimate &&
    translations.participantTransport?.costHelp &&
    translations.participantTransport?.estimatedArrival &&
    translations.participantTransport?.estimatedReturnArrival
  ));
}

console.log("transport rework contracts passed");
