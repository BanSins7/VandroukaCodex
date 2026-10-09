import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const src = (name) => fs.readFileSync(path.join(root, name), 'utf8');
let successes = 0;
function check(name, fn) {
  try { fn(); successes++; console.log(`PASS ${name}`); }
  catch (error) { console.error(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}
const rag = src('server/src/rag/routes.ts');
const chat = src('client/src/app/api/ai/chat/route.ts');
const ragContext = src('client/src/lib/ragContext.ts');
const eventData = src('client/src/landing/data/eventsData.ts');
const route = src('client/src/components/trip-workspace/TripRouteView.tsx');
const state = src('server/src/trips/creationState.ts');
const health = src('server/src/index.ts');
const guestPlanner = src('server/src/guestPlanner/service.ts');

check('RAG endpoints require service auth AND JWT trip reader permissions', () => {
  assert.match(rag, /ragRouter\.post\("\/context", requireServiceAuth/);
  assert.match(rag, /ragRouter\.post\("\/trip-context", requireServiceAuth/);
  assert.match(rag, /const user = bearer \? verifyAccess\(bearer\)/);
  assert.match(rag, /authorizeTrip\(tripId, user\.sub, "trip:read"\)/);
  assert.match(rag, /if \(parsed\.data\.tripId && !userId\) return/);
  assert.doesNotMatch(rag, /parsed\.data\.currentUserId/);
});
check('Legacy AI refuses unauthorized trip context before asking AI provider', () => {
  assert.match(chat, /await requireTripReadAccess\(req, tripId\)/);
  assert.ok(chat.indexOf('await requireTripReadAccess') < chat.indexOf('await createChatCompletion('));
  assert.match(ragContext, /Authorization: `Bearer \$\{options\.accessToken\}`/);
});
check('Authenticated group Alesya forwards bearer and ignores client-supplied userId', () => {
  const group = src('client/src/app/api/ai/group-chat/route.ts');
  assert.match(group, /fetchAlesyaTripSnapshot\(tripId, currentLocationFromContext\(aiContext\), req\.headers/);
  assert.match(group, /accessToken: req\.headers\.get\("authorization"\)/);
  assert.doesNotMatch(group, /aiContext\.currentUserId/);
});
check('CMS curation appends a truly new 180th published event, preserving historic rows', () => {
  const section = eventData.match(/export function curateCalendarEvents\(source: AppEvent\[\]\): AppEvent\[\] \{[\s\S]*?\n\}/)?.[0];
  assert.ok(section, 'curateCalendarEvents not found');
  const js = section
    .replace('export function curateCalendarEvents(source: AppEvent[]): AppEvent[]', 'function curateCalendarEvents(source)')
    .replaceAll('new Set<string>()','new Set()');
  const old = [
    {id:'historic-1', title:'Festival', eventDate:'2024-05-10', image:'historic.jpg', status:'archived'},
    {id:'historic-2', title:'Museum', eventDate:'2024-06-11', image:'museum.jpg', status:'archived'}
  ];
  const title = (v) => v.toLowerCase();
  const year = (e) => Number(e.eventDate.slice(0,4));
  const curate = new Function('allEvents','comparableEventTitle','eventYear',`${js};return curateCalendarEvents;`)(old,title,year);
  const merged = curate([
    {id:'historic-1', title:'Festival', eventDate:'2024-05-10', status:'published', image:'', description:'CMS edit'},
    {id:'cms-2026', title:'Festival', eventDate:'2026-05-10', image:'new.jpg', status:'published'},
    {id:'cms-draft', title:'Secret', eventDate:'2026-05-10', status:'draft'},
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].description, 'CMS edit');
  assert.equal(merged[0].image, 'historic.jpg');
  assert.equal(merged[2].id, 'cms-2026');
  assert.equal(merged[2].eventDate, '2026-05-10');
  assert.ok(!merged.some((event) => event.id === 'cms-draft'));
});
check('Mixed-year calendars use the corrected selector on landing AND dashboard', () => {
  for (const file of [
    'client/src/landing/pages/Events.tsx',
    'client/src/landing/components/EventsSection.tsx',
    'client/src/components/screens/DashboardEventsScreen.tsx',
  ]) {
    const page = src(file);
    assert.match(page,/eventsForCalendarSelectionAcrossYears\(sourceEvents, visibleDate/);
    assert.doesNotMatch(page,/sourceEvents\.map\(eventYear\)\.find/);
  }
});
check('Route events are custom stops, not bogus catalog selection IDs', () => {
  const segment = route.split('const handleAddNearbySuggestion')[1];
  assert.ok(segment);
  assert.match(segment,/if \(suggestion\.kind === "event"\)/);
  assert.match(segment,/type: "custom"/);
  assert.match(segment,/saveTripRoute\(tripId, \{ stops: nextStops, legs: nextLegs \}\)/);
  const position = segment.indexOf('} else {\n        await ensureTripOnServer(tripId);\n        await addLocationSelection(');
  assert.ok(position > segment.indexOf('if (suggestion.kind === "event")'));
  assert.doesNotMatch(src('client/src/lib/calendarEventRoute.ts'), /\bawait addLocationSelection\s*\(/);
});
check('Dismissed event IDs persist in validated creation state and filter restored map', () => {
  assert.match(state,/dismissedSuggestedEventIds: z\.array\(z\.string\(\)\.max/);
  assert.match(route,/\[key\]: nextDismissed/);
  assert.match(route,/patchCreationState\(tripId/);
  assert.match(route,/excludedIds: \[\.\.\.excludedSuggestionIds, \.\.\.dismissedEventIds\]/);
});
check('Health readiness checks PostgreSQL and returns 503, while live is separate', () => {
  assert.match(health,/app\.get\("\/api\/health\/live"/);
  assert.match(health,/app\.get\("\/api\/health\/ready", readiness\)/);
  assert.match(health,/app\.get\("\/api\/health", readiness\)/);
  assert.match(health,/const readinessQuery = \{ text: "SELECT 1", query_timeout: 3000 \};/);
  assert.match(health,/await pool\.query\(readinessQuery\)/);
  assert.match(health,/res\.status\(503\)\.json\(\{ ok: false, database: "unavailable" \}\)/);
});
check('Guest planner imported state includes persisted dismissal lists', () => {
  const importedState = guestPlanner.split('const creationState = defaultTripCreationState({')[1]?.split('const routeJson =')[0];
  assert.ok(importedState, 'guest planner import state missing');
  assert.match(importedState, /dismissedSuggestedPlaceIds: \[\]/);
  assert.match(importedState, /dismissedSuggestedEventIds: \[\]/);
});
if (!process.exitCode) console.log(`Five fixes QA passed: ${successes}/${successes}`);
