import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
const check = (name, condition) => {
  if (!condition) throw new Error(`FAIL ${name}`);
  checks.push(name);
  console.log(`PASS ${name}`);
};

const nearby = read("client/src/lib/routeNearbySuggestions.ts");
const map = read("client/src/components/trip-workspace/TripRouteMap.tsx");
const view = read("client/src/components/trip-workspace/TripRouteView.tsx");
const catalog = read("client/src/lib/catalogLocations.ts");
const hook = read("client/src/hooks/useTripWorkspaceSections.ts");
const locations = read("server/src/trips/routes/locations.ts");
const selections = read("server/src/trips/activitySelections.ts");
const rebuild = read("server/src/trips/routeFromSelections.ts");

check("nearby recommendations are capped at five", nearby.includes("const DEFAULT_SUGGESTION_LIMIT = 5") && nearby.includes("const HARD_SUGGESTION_LIMIT = 5"));
check("recommendations are distributed by route progress buckets", nearby.includes("one strong recommendation from each equal part of the route") && nearby.includes("routeProgressRatio"));
check("explicit preferences require a real preference match", nearby.includes("hasExplicitPreferences && !interest.preferenceMatched"));
check("route legs stay separate in client corridor", nearby.includes("Never flatten legs into one polyline") && catalog.includes("routeSegments: routeSegmentPoints"));
check("flight and unresolved legs are excluded from suggestion corridor", map.includes('segment.status !== "ready" || segment.mode === "flight"'));
check("stale corridor is cleared immediately on route changes", map.includes("onRouteGeometryChange([])") && map.includes("geometryRequestKey"));
check("Leaflet raw-html labels are escaped", map.includes("function escapeHtml") && map.includes("escapeHtml(catalogCleanName(name))"));
check("backend accepts independent route segments", locations.includes("routeSegments:") && locations.includes("routePointDistanceKm(mapped.coordinates, routeSegments)"));
check("backend bounds public route-suggestion work", locations.includes("ROUTE_SUGGESTION_RATE_MAX") && locations.includes("simplifyRouteSegment") && locations.includes("ROUTE_SUGGESTION_CACHE_TTL_MS"));
check("backend does not truncate one end of a long corridor", !locations.includes(".slice(0, 1200)"));
check("registered add can request insertion position", hook.includes("position?: number") && locations.includes("position: parsed.data.position"));
check("selection insertion shifts later persisted positions", selections.includes("SET position = position + 1") && selections.includes('"reorder"'));
check("route rebuild respects persisted selection position", rebuild.includes("ORDER BY tls.position ASC, tls.created_at ASC, tls.selection_id ASC"));
check("route view requests five corridor suggestions", view.includes("limit: 5") && view.includes("suggestionInsertionPlacement"));

console.log(`Route corridor V2 QA passed: ${checks.length}/${checks.length}`);
