import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
let count = 0;
function check(name, fn) {
  try { fn(); count++; console.log(`PASS ${name}`); }
  catch (error) { console.error(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}
const cal = read('server/src/trips/routes/calendar.ts');
const chat = read('server/src/trips/routes/chat.ts');
const internal = read('server/src/internal/routes.ts');
const next = read('client/src/app/api/ai/group-chat/route.ts');
const ui = read('client/src/lib/alesyaChatReply.ts');
const trips = read('server/src/trips/routes/index.ts');
const dates = read('server/src/lib/tripTravelDates.ts');
const builder = read('server/src/trips/calendarFromRoute.ts');
const route = read('server/src/trips/routeFromCalendar.ts');
const booking = read('server/src/trips/routes/bookings.ts');
const polls = read('server/src/trips/routes/polls.ts');

check('P0 single and batch calendar upsert bound to owning trip', () => {
  assert.equal((cal.match(/WHERE calendar_events\.trip_id = EXCLUDED\.trip_id/g) ?? []).length, 2);
  assert.equal((cal.match(/RETURNING id`/g) ?? []).length, 2);
});
check('P0 single-event calendar SQL has matching 13 columns and 13 values', () => {
  const start = cal.indexOf('INSERT INTO calendar_events (id, trip_id, date, type, title_key, title, tag_key, tag, lines_json, image, booking_id, start_time, position)');
  const statement = cal.slice(start, cal.indexOf('ON CONFLICT (id)', start));
  assert.match(statement, /VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7, \$8, \$9::jsonb, \$10, \$11, \$12::time, \$13\)/);
});
check('P0 calendar batch is transactional and rejects foreign ID before upsert', () => {
  assert.match(cal, /withTransaction\(async \(client\)/);
  assert.match(cal, /existing\.rows\.some\(\(event\) => event\.trip_id !== tripId\)/);
  assert.match(cal, /if \(result\.rows\.length !== parsed\.data\.events\.length\) throw/);
  assert.match(cal, /CALENDAR_DUPLICATE_IDS/);
});
check('P0 client can no longer fabricate trusted AI replies', () => {
  assert.match(chat, /chatRouter\.post\("\/ai-reply",/);
  assert.match(chat, /AI_REPLY_FORBIDDEN/);
  assert.doesNotMatch(ui, /api\.post<[^>]*>\(`\/trips\/\$\{tripId\}\/messages\/ai-reply`/);
});
check('P0 trusted Next server persists AI output with service secret and JWT', () => {
  assert.match(next, /x-service-token/);
  assert.match(next, /Authorization: authorization/);
  assert.match(next, /savedMessage/);
  assert.match(internal, /verifyAccess\(bearer\)/);
  assert.match(internal, /authorizeTrip\(tripId, actor\.sub, "chat:write"\)/);
});
check('P0 UI requires returned persisted AI message instead of client-authored text', () => {
  assert.match(ui, /if \(response\.savedMessage\?\.id && response\.savedMessage\.type === "ai"\)/);
  assert.match(ui, /persistToGroupChat: livePersist && surface === "group-chat"/);
});
check('P1 trip columns remain the canonical dates', () => {
  assert.match(dates, /if \(!startDate\) startDate = creationStart/);
  assert.doesNotMatch(dates, /if \(cs\.onboardingCompleted === true\)/);
});
check('P1 settings validate ISO dates and order and atomically sync creation snapshot', () => {
  assert.match(trips, /strictIsoDate\(nextStart\)/);
  assert.match(trips, /nextStart > nextEnd/);
  assert.match(trips, /jsonb_set\(/);
  assert.match(trips, /rebuildCalendarFromRouteInTx\(client, trip\.id\)/);
  assert.match(trips, /TRIP_DATES_ROUTE_CONFLICT/);
  assert.match(trips, /TRIP_DATES_CALENDAR_CONFLICT/);
});
check('P1 calendar generation no longer extends trip window from old route days', () => {
  assert.match(builder, /const tripEndDate = travelDates\.endDate/);
  assert.doesNotMatch(builder, /routeEndDate > travelDates\.endDate/);
  assert.match(cal, /eventDatesWithinTrip/);
});
check('P1 rearranged transport segments reused only for exact ordered pairs', () => {
  assert.match(route, /const prev = legByPair\.get\(`\$\{fromId\}:\$\{toId\}`\) \?\? null/);
  assert.doesNotMatch(route, /oldLegs\.rows\[i\] \?\? null/);
});
check('P1 confirmed bookings require real positive amounts', () => {
  assert.match(booking, /effectiveAmount <= 0/);
  assert.match(booking, /BOOKING_AMOUNT_INVALID/g);
  assert.match(booking, /z\.number\(\)\.finite\(\)\.min\(0\)/);
});
check('P1 booking payer and shares require active group members', () => {
  assert.match(booking, /validateBookingParticipants\(/);
  assert.match(booking, /BOOKING_PAYER_FORBIDDEN/);
  assert.match(booking, /BOOKING_PARTICIPANT_NOT_FOUND/);
});
check('P2 chat cursor sorts on date plus ID with stable encoded continuation', () => {
  assert.match(chat, /\(created_at, id\) < \(\$2::timestamptz, \$3::text\)/);
  assert.equal((chat.match(/ORDER BY created_at DESC, id DESC/g) ?? []).length, 2);
  assert.match(chat, /toString\("base64url"\)/);
});
check('P2 group chat polls enforce same paid access as messages', () => {
  assert.equal((polls.match(/billing\.tier === "FREE"/g) ?? []).length, 2);
});
console.log(`P0-P2 product safeguards: ${count}/14 passed`);
if (count !== 14) process.exitCode = 1;
