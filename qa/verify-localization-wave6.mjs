import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');
const locales = ['ru','be','en','zh'];
const dictionaries = Object.fromEntries(locales.map(x=>[x, JSON.parse(read(`client/src/i18n/locales/${x}/translation.json`))]));
const keys = [
 'tripWorkspace.settings.routeDateConflict',
 'tripWorkspace.settings.calendarDateConflict',
 'groupChat.reactionLabel',
 'groupChat.addReactionLabel',
 'tripWorkspace.calendar.manualRouteWalk',
 'tripWorkspace.calendar.manualRouteFood',
 'tripWorkspace.calendar.manualRouteOther',
 'tripWorkspace.calendar.manualRoutePoint',
 'tripWorkspace.route.emptyTitle',
 'tripWorkspace.route.emptyText'
];
const lookup=(dict,key)=>key.split('.').reduce((v,k)=>v?.[k],dict);
const placeholders=(text)=>[...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(x=>x[1]).sort();
let passed = 0;
function test(name, fn) { fn(); ++passed; console.log(`PASS ${name}`); }
for (const key of keys) test(`complete and equivalent dictionary: ${key}`,()=> {
 const source=lookup(dictionaries.ru,key);
 assert.equal(typeof source,'string');assert.ok(source.trim());
 for (const locale of locales.slice(1)) {
  const value=lookup(dictionaries[locale],key);
  assert.equal(typeof value,'string',`${locale}:${key}`);
  assert.ok(value.trim(),`${locale}:${key}`);
  assert.deepEqual(placeholders(value),placeholders(source),`${locale}:${key} parameters`);
  if (locale==='en'||locale==='zh') assert.ok(!/[А-Яа-яЁёЎўІі]/u.test(value),`${locale}:${key} unexpected Cyrillic`);
 }
});

test('trip settings API conflict messages translated',()=> {
 const src=read('client/src/components/trip-workspace/TripSettingsView.tsx');
 for(const key of ['routeDateConflict','calendarDateConflict'])assert.ok(src.includes(`t("tripWorkspace.settings.${key}")`));
 assert.ok(!src.includes('showToast.error("Некоторые остановки'));
 assert.ok(!src.includes('showToast.error("В календаре есть события'));
});
test('group chat reaction buttons have localized screen-reader labels',()=>{
 const src=read('client/src/components/GroupChat.tsx');
 for(const key of ['reactionLabel','addReactionLabel']) assert.ok(src.includes(`t("groupChat.${key}"`));
 assert.ok(!src.includes('aria-label={`Реакция'));
 assert.ok(!src.includes('aria-label={`Поставить'));
});
test('calendar manual route stop type translated at creation',()=>{
 const src=read('client/src/components/trip-workspace/TripCalendarView.tsx');
 for(const key of ['manualRouteWalk','manualRouteFood','manualRouteOther','manualRoutePoint'])assert.ok(src.includes(`"tripWorkspace.calendar.${key}"`));
 assert.ok(!src.includes('kind === "walk" ? "Прогулка"'));
 assert.match(src, /routeStopFromManualEvent\s*\(\s*event,\s*addEventKind,\s*baseWeekStart,\s*routeStops,\s*addEventCoordinates,\s*t\s*\)/, "Manual route stop must receive translated labels");
});
test('assistant and other trip route fallbacks use translated keys',()=>{
 const assistant=read('client/src/components/trip-workspace/TripAlesyaAssistant.tsx');
 assert.ok(!assistant.includes('"Пользователь"'));
 assert.ok(!/defaultValue:\s*"[А-Яа-яЁё]/u.test(assistant));
 const route=read('client/src/components/trip-workspace/TripRouteView.tsx');
 assert.ok(!/defaultValue:\s*"[А-Яа-яЁё]/u.test(route));
 const onboarding=read('client/src/components/alesya/OnboardingAlesyaWidget.tsx');
 assert.ok(onboarding.includes('content: t("onboarding.alesyaError")'));
});
test('2024 event correction is narrowly scoped and does not delete CMS events',()=>{
 const sql=read('server/migrations/094_calendar_event_unesco_taxonomy_cleanup.sql');
 assert.match(sql,/UPDATE public\.location_catalog/);
 assert.match(sql,/id LIKE 'event-2024-%'/);
 assert.match(sql,/'calendar-event'/);
 assert.match(sql,/array_remove\(/);
 assert.doesNotMatch(sql,/\bDELETE\b\s+FROM\b/iu);
 assert.doesNotMatch(sql,/\bUPDATE\s+cms\.events\b/iu);
 const admin=read('client/src/app/api/admin/resources/[resource]/route.ts');
 assert.ok(admin.includes("l.id LIKE 'event-2024-%'"));
 assert.ok(admin.includes("'calendar-event'"));
});
test('full 179-item event translation remains present',()=>{
 const j=JSON.parse(read('client/src/i18n/calendarEvents179.json'));
 assert.equal(j.sourceCount,179);
 assert.equal(Object.keys(j.events).length,179);
});
console.log(`Wave 6 targeted localization & taxonomy: ${passed}/${passed} passed`);
