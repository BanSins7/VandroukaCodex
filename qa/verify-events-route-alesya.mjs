import fs from "node:fs";
import vm from "node:vm";

const read = (file) => fs.readFileSync(file, "utf8");
const data = JSON.parse(read("client/src/landing/data/allEvents179.json"));
const route = read("client/src/lib/routeNearbySuggestions.ts");
const view = read("client/src/components/trip-workspace/TripRouteView.tsx");
const map = read("client/src/components/trip-workspace/TripRouteMap.tsx");
const dashboard = read("client/src/components/screens/DashboardEventsScreen.tsx");
const detail = read("client/src/landing/pages/EventDetail.tsx");
const knowledge = read("client/src/lib/eventKnowledge.ts");
const dialogue = read("client/src/lib/alesyaDialogue.ts");
const chat = read("client/src/lib/alesyaChatReply.ts");
const server = read("server/src/trips/routes/locations.ts");
const migration = read("server/migrations/090_calendar_events_route_points.sql");

const checks = [];
function check(name, ok, extra = "") {
  if (!ok) {
    console.error(`FAIL ${name}${extra ? ` — ${extra}` : ""}`);
    process.exitCode = 1;
  } else {
    checks.push(name);
    console.log(`PASS ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

const coordinateEvents = data.events.filter((event) =>
  event.latitude != null
  && event.longitude != null
  && Number.isFinite(Number(event.latitude))
  && Number.isFinite(Number(event.longitude)));

check("179 events remain indexed", data.events.length === 179);
check(
  "47 exact-coordinate event rows are available for route use",
  coordinateEvents.length === 47,
  `count=${coordinateEvents.length}`,
);
check(
  "route-event matching uses exact date overlap",
  route.includes("return eventLower <= tripUpper && eventUpper >= tripLower"),
);
check(
  "historical dates are not projected into later years",
  !route.includes("projectedStart") && !route.includes("for (let year ="),
);
check(
  "event suggestions use real route corridor distance",
  route.includes("projectPointToRoute(coordinates, corridor)")
    && route.includes("projection.distanceKm > radiusKm")
    && route.includes("event.latitude == null || event.longitude == null"),
);
check(
  "route view merges place and event suggestions",
  view.includes("[...nearbySuggestions, ...eventSuggestions]"),
);
check(
  "event add uses V2 insertion position",
  view.includes("placement.selectionPosition")
    && view.includes('suggestion.kind === "event"'),
);
check(
  "event route marker is visually distinct",
  map.includes('suggestion.kind === "event"')
    && map.includes("route-suggestion-marker--event"),
);
check(
  "dashboard can add precise-coordinate events",
  dashboard.includes("addCalendarEventToTrip")
    && dashboard.includes("tripWorkspace.locations.addToRoute"),
);
check(
  "dashboard CTA is outside the article Link",
  dashboard.includes("<article")
    && dashboard.includes("eventCardLink")
    && dashboard.includes("eventActions"),
);
check(
  "event detail can add to active trip",
  detail.includes("addCalendarEventToTrip")
    && detail.includes("eventHasRouteCoordinates(sourceEvent)"),
);
check(
  "Alesya indexes all 179 event cards",
  knowledge.includes("allEvents") && knowledge.includes("179"),
);
check(
  "Alesya gets historical-date safety guidance",
  knowledge.includes("не переносить историческую дату"),
);
check(
  "dialogue injects event knowledge",
  dialogue.includes("buildEventKnowledgeForAlesya")
    && dialogue.includes("eventKnowledge"),
);
check(
  "chat passes current question into Alesya context",
  chat.includes(
    "buildDialogueAiContext(trip, recentMessages, currentUserId, question)",
  ),
);
check(
  "ordinary Locations hides synthetic event rows",
  server.includes("HIDDEN_CALENDAR_EVENT_SQL")
    && server.includes("calendar-event"),
);
check(
  "internal event image paths are supported",
  server.includes("events-all") && server.includes("staticInternalImage"),
);
check(
  "migration seeds exactly 47 coordinate events",
  (migration.match(/\('event-2024-/g) ?? []).length === 47,
);
check(
  "event rows use dedicated event knowledge instead of generic Alesya catalog",
  migration.includes("alesya_enabled=false"),
);

// Execute the actual TypeScript coordinate guard in isolation. String checks for
// "!= null" would reject valid refactors that fail closed on missing coordinates.
check(
  "null event coordinates never become 0,0 route points",
  (() => {
    const source = read("client/src/lib/calendarEventRoute.ts");
    const matched = source.match(/export function eventHasRouteCoordinates\([\s\S]*?\n\}/);
    if (!matched) return false;
    const javascript = matched[0].replace(
      "export function eventHasRouteCoordinates(event: AppEvent | null | undefined): event is AppEvent {",
      "function eventHasRouteCoordinates(event) {",
    );
    try {
      const guard = vm.runInNewContext(`(${javascript})`, Object.create(null), { timeout: 1000 });
      const cases = [
        [null, false],
        [undefined, false],
        [{ latitude: null, longitude: 27.5 }, false],
        [{ latitude: 53.9, longitude: null }, false],
        [{ latitude: 0, longitude: 0 }, false],
        [{ latitude: "", longitude: 27.5 }, false],
        [{ latitude: "not-a-number", longitude: 27.5 }, false],
        [{ latitude: 59, longitude: 27.5 }, false],
        [{ latitude: 53.9, longitude: 12 }, false],
        [{ latitude: 53.9, longitude: 27.56 }, true],
        [{ latitude: "53.9", longitude: "27.56" }, true],
      ];
      return cases.every(([input, expected]) => guard(input) === expected);
    } catch (error) {
      console.error("Coordinate guard runtime test failed:", error);
      return false;
    }
  })(),
);

if (process.exitCode) process.exit(process.exitCode);
console.log(`Events route/Alesya part 2 QA passed: ${checks.length}/${checks.length}`);
