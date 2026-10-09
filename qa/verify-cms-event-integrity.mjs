import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const read = (file) => fs.readFileSync(file, 'utf8');
const sync = read('client/src/payload/scripts/sync-document-events.ts');
const calendar = read('client/src/landing/data/eventsData.ts');
const api = read('client/src/app/api/cms/events/route.ts');
const route = read('client/src/lib/calendarEventRoute.ts');
const enriched = JSON.parse(read('client/src/landing/data/allEvents179.json'));
const legacy = JSON.parse(read('client/src/landing/data/eventsDocument2024.json'));

function test(name, action) { action(); console.log(`PASS ${name}`); }

test('full 179 records retained', () => {
  assert.equal(enriched.events.length, 179);
  assert.equal(enriched.photoCount, 179);
  assert.equal(enriched.missingPhotoCount, 0);
});
test('production import does not overwrite existing CMS rows', () => {
  assert.match(sync, /if \(current\)\s*\{\s*skippedExisting \+= 1;\s*continue;/);
  assert.doesNotMatch(sync, /await payload\.update\(\{ collection: "events"/);
});
test('historic auto-seeded CMS cannot override enriched event details/photos', () => {
  assert.match(calendar, /legacyCmsSeed = cms\.status === "archived" && cms\.verificationStatus === "historical"/);
  assert.match(calendar, /\.\.\.cms,\s*\.\.\.historic,\s*id: historic\.id,/);
  assert.match(calendar, /image: historic\.image \|\| cms\.image/);
});
test('verified CMS changes are still supported', () => {
  assert.match(calendar, /\.\.\.historic,\s*\.\.\.cms,\s*id: historic\.id,/);
});
test('CMS numeric converter preserves null', () => {
  const functionSource = api.match(/function getNullableNumber\(value: unknown\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(functionSource);
  const js = functionSource.replace('value: unknown', 'value');
  const convert = vm.runInNewContext(`(${js.replace('function getNullableNumber', 'function')})`);
  assert.equal(convert(null), null);
  assert.equal(convert(undefined), null);
  assert.equal(convert(''), null);
  assert.equal(convert('   '), null);
  assert.equal(convert('52.1'), 52.1);
});
test('route event coordinates reject 0,0 and out-of-Belarus input', () => {
  assert.match(route, /lat >= 51 && lat <= 57 && lng >= 22 && lng <= 34/);
  assert.match(route, /if \(!event \|\| event\.latitude == null \|\| event\.longitude == null\) return false/);
});
test('new 2024 legacy import conflicts with enriched photos without the guard', () => {
  const normalize = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const mapped = new Map(legacy.events.map(e => [normalize(e.title), e]));
  const conflict = enriched.events.filter(e => mapped.get(normalize(e.title))?.image !== e.image).length;
  assert.ok(conflict >= 150, `expected broad drift, got ${conflict}`);
});
console.log('CMS event integrity: 7/7 passed');
