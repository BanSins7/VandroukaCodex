/** Wave 3 non-payment tests: real route graph behavior + SQL/authorization contract. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0;
function check(name, fn) {
  try { fn(); console.log(`PASS ${name}`); passed++; }
  catch (err) { console.error(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
}
const route = read('server/src/trips/routes/route.ts');
const graph = read('server/src/trips/routeGraphValidation.ts');
const creation = read('server/src/trips/creationState.ts');
const creationAPI = read('server/src/trips/routes/creation.ts');
const workspace = read('server/src/trips/routes/workspace.ts');

check('route accepts only endpoints submitted in the same save', () => {
  assert.match(route, /routeGraphIssues\(route\)/);
  assert.match(route, /const fromId = stopIdMap\.get\(fromRaw\)!/);
  assert.match(route, /const toId = stopIdMap\.get\(toRaw\)!/);
  assert.doesNotMatch(route, /stopIdMap\.get\(fromRaw\)\s*\?\?\s*fromRaw/);
  assert.doesNotMatch(route, /stopIdMap\.get\(toRaw\)\s*\?\?\s*toRaw/);
});
check('full route writes serialize using PostgreSQL row lock before deleting', () => {
  const write = route.slice(route.indexOf('routeRouter.put('));
  const lock = write.indexOf('SELECT id FROM trips WHERE id = $1 FOR UPDATE');
  const removal = write.indexOf('DELETE FROM route_legs');
  assert(lock >= 0 && removal > lock);
  assert.match(write, /withTransaction\(async \(client\)/);
});
check('route writes enforce membership and route:write capability', () => {
  assert.match(route, /assertTripMember\(tripId, req\.user!\.sub, "route:write"\)/);
});
check('creation PATCH locks and merges latest state in same transaction', () => {
  assert.match(creation, /export async function patchTripCreationState/);
  assert.match(creation, /withTransaction\(async \(client\)/);
  const body=creation.slice(creation.indexOf('export async function patchTripCreationState'));
  const select=body.indexOf('SELECT creation_state_json FROM trips WHERE id = $1 FOR UPDATE');
  const merge=body.indexOf('mergeCreationState(current, patch)');
  const update=body.indexOf('UPDATE trips SET creation_state_json = $1::jsonb');
  assert(select>=0 && merge>select && update>merge);
  assert.match(creationAPI, /patchTripCreationState\(tripId, patch\.data\)/);
  assert.doesNotMatch(creationAPI, /const current = await ensureTripCreationState\(tripId\);\s*const merged/);
});
check('lazy creation-state initialization uses compare-and-set', () => {
  assert.match(creation, /coalesce\(creation_state_json, 'null'::jsonb\) = coalesce\(\$3::jsonb, 'null'::jsonb\)/);
  assert.match(creation, /if \(concurrent\) return concurrent/);
});
check('workspace uses scoped auth and no-store', () => {
  assert.match(workspace, /authorizeTrip\(tripId, userId, "trip:read"\)/);
  assert.match(workspace, /Cache-Control", "private, no-store"/);
});
check('workspace does not disclose internal SQL exceptions', () => {
  assert.match(workspace, /errors\[section\] = "Section temporarily unavailable"/);
  assert.doesNotMatch(workspace, /errors\[section\] = message/);
  assert.match(workspace, /console\.error\(/);
});
check('graph validation is pure and knows no global foreign IDs', () => {
  assert.match(graph, /export function routeGraphIssues/);
  assert.doesNotMatch(graph, /from ["'](?:pg|\.\.\/db)/);
});

const src = pathToFileURL(path.join(root, 'server/src/trips/routeGraphValidation.ts')).href;
const testCode = `
import assert from 'node:assert/strict';
import {routeGraphIssues as issues} from ${JSON.stringify(src)};
const valid = (stops, legs) => issues({stops, legs});
const cases = [
  ['empty route', [], [], 0],
  ['single route stop', [{id:'a'}], [], 0],
  ['connected route', [{id:'a'},{id:'b'}], [{fromStopId:'a',toStopId:'b'}], 0],
  ['snake case endpoints', [{id:'a'},{id:'b'}], [{from_stop_id:'a',to_stop_id:'b'}], 0],
  ['implicit generated stop IDs', [{},{}], [{fromStopId:'stop-0',toStopId:'stop-1'}], 0],
  ['unknown foreign from stop', [{id:'a'}], [{fromStopId:'foreign-id',toStopId:'a'}], 1],
  ['unknown foreign to stop', [{id:'a'}], [{fromStopId:'a',toStopId:'foreign-id'}], 1],
  ['both endpoints missing', [{id:'a'}], [{}], 2],
  ['duplicate explicit stop IDs', [{id:'a'},{id:'a'}], [], 1],
  ['explicit collides with implicit ID', [{id:'stop-1'},{}], [], 1],
  ['blank stop ID', [{id:''}], [], 1],
];
for (const [name, stops, legs, count] of cases) {
  const result=valid(stops,legs); assert.equal(result.length, count, name);
  console.log('PASS graph behavior: '+name);
}
`;
const child = spawnSync(process.execPath, ['--experimental-strip-types','--input-type=module','-e',testCode], {
  cwd: root, encoding:'utf8', env:{...process.env, NODE_NO_WARNINGS:'1'}
});
if (child.stdout) process.stdout.write(child.stdout);
if (child.stderr) process.stderr.write(child.stderr);
check('11 route graph behavioral scenarios', () => assert.equal(child.status, 0, `child failed: ${child.stderr}`));
console.log(`Wave 3 integrity static/behavioral groups: ${passed}/9 passed`);
if (passed!==9) process.exitCode=1;
