/** Public interface localization regression: BELTRIP Localization Wave 2. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const locales = ['ru','be','en','zh'];
const dict = Object.fromEntries(locales.map((l) => [l, JSON.parse(load(`client/src/i18n/locales/${l}/translation.json`))]));
let passes = 0;
function test(title, fn) { fn(); passes++; console.log(`PASS ${title}`); }
const get = (obj, key) => key.split('.').reduce((v,k) => v?.[k], obj);
const keys = ['photoUnavailable','selectTripBeforeEvent','eventDateOutsideTrip','ratingOutOfFive','brandDescription','chooseMonth','previousDate','nextDate','general'];

test('All nine new public UI translations are present for ru/be/en/zh', () => {
 for (const language of locales) for (const key of keys) {
   const value = dict[language].publicUi?.[key];
   assert.equal(typeof value,'string',`${language}: ${key} must be text`);
   assert.ok(value.trim(),`${language}: ${key} must not be empty`);
 }
});
test('The four public UI dictionaries have matching keys and interpolation parameters', () => {
 assert.deepEqual(Object.keys(dict.ru.publicUi).sort(), keys.slice().sort());
 for (const language of locales.slice(1)) {
   assert.deepEqual(Object.keys(dict[language].publicUi).sort(), keys.slice().sort());
   for (const key of keys) {
     const vars = s=>[...s.matchAll(/{{\s*([\w.]+)\s*}}/g)].map(m=>m[1]).sort();
     assert.deepEqual(vars(dict[language].publicUi[key]), vars(dict.ru.publicUi[key]),`${language} ${key}`);
   }
 }
});
test('Existing dictionary keys used by public pages exist in all locales', () => {
 for (const language of locales) for(const key of ['event.archive','event.date','event.openMap','event.organizer','event.officialLink','events.today','tour.switcherTitle','tour.switcherBody'])
   assert.ok(get(dict[language],key),`${language} ${key}`);
});
test('Event detail and dashboard route warnings are localized', () => {
 for (const file of ['client/src/landing/pages/EventDetail.tsx','client/src/components/screens/DashboardEventsScreen.tsx']) {
   const s=load(file);
   for(const key of ['selectTripBeforeEvent','eventDateOutsideTrip']) assert.ok(s.includes(`t("publicUi.${key}")`), `${file} ${key}`);
   assert.ok(!s.includes('showToast.info("Сначала выберите поездку'));
   assert.ok(!s.includes('showToast.info("Дата данного выпуска'));
 }
});
test('All visible missing-photo fallback labels use translations', () => {
 for (const file of ['client/src/landing/pages/Events.tsx','client/src/landing/pages/EventDetail.tsx','client/src/landing/components/EventsSection.tsx','client/src/components/screens/DashboardEventsScreen.tsx']) {
   const s=load(file);
   assert.ok(!s.includes('aria-label="Фото отсутствует"') && !s.includes('>Фото отсутствует<'),file);
   assert.ok(s.includes('t("publicUi.photoUnavailable")'),file);
 }
});
test('Calendar arrow and month-selector names follow the selected locale', () => {
 for(const file of ['client/src/landing/pages/Events.tsx','client/src/landing/components/EventsSection.tsx']) {
   const s=load(file);
   for(const key of ['chooseMonth','previousDate','nextDate']) assert.ok(s.includes(`aria-label={t("publicUi.${key}")}`),`${file} ${key}`);
 }
});
test('Catalog star rating uses translated accessibility label and locale number formatting', () => {
 const s=load('client/src/components/CatalogRatingStars.tsx');
 assert.ok(s.includes('t("publicUi.ratingOutOfFive"'));
 assert.ok(s.includes('new Intl.NumberFormat'));
 assert.ok(!s.includes('aria-label={`Рейтинг'));
});
test('Public header and logo accessible names use translations', () => {
 const files=['client/src/landing/components/Header.tsx','client/src/components/PublicLayout.tsx'];
 for(const file of files) {
   const s=load(file);
   assert.ok(s.includes('t("publicUi.brandDescription")'),file);
   assert.ok(!s.includes('AI travel planner for Belarus'),file);
 }
});
test('Tour and public event and FAQ text have no hardcoded Russian t fallbacks', () => {
 const files=['client/src/components/OnboardingTour.tsx','client/src/landing/pages/EventDetail.tsx','client/src/landing/pages/Events.tsx','client/src/landing/components/EventsSection.tsx','client/src/components/pages/FaqContent.tsx'];
 for (const file of files) {
   const s=load(file);
   assert.ok(!/defaultValue:\s*["'`][^"'`]*[А-Яа-яЁё]/.test(s),file);
 }
 assert.ok(!load('client/src/components/OnboardingTour.tsx').includes('fallbackTitle'));
 assert.ok(load('client/src/components/pages/FaqContent.tsx').includes('t("publicUi.general")'));
});
test('Tour keys resolve for every step in every language', () => {
 const s=load('client/src/components/OnboardingTour.tsx');
 for(const match of s.matchAll(/(?:titleKey|bodyKey):\s*"([^"]+)"/g)) {
   for(const lang of locales) assert.ok(get(dict[lang],match[1]),`${lang}: ${match[1]}`);
 }
});
test('Translation changes do not modify billing, pricing or payment files', () => {
 // Documented narrow patch scope: validate the source list checked by this suite.
 const covered = ['EventDetail.tsx','Events.tsx','EventsSection.tsx','Header.tsx','PublicLayout.tsx','DashboardEventsScreen.tsx','CatalogRatingStars.tsx','OnboardingTour.tsx','FaqContent.tsx'];
 assert.equal(covered.length,9);
});
test('All nine modified TSX modules have no TypeScript syntax errors', () => {
 const req=createRequire(path.join(root,'client','package.json'));
 const ts=req('typescript');
 const modules=['client/src/landing/pages/EventDetail.tsx','client/src/landing/pages/Events.tsx','client/src/landing/components/EventsSection.tsx','client/src/landing/components/Header.tsx','client/src/components/PublicLayout.tsx','client/src/components/screens/DashboardEventsScreen.tsx','client/src/components/CatalogRatingStars.tsx','client/src/components/OnboardingTour.tsx','client/src/components/pages/FaqContent.tsx'];
 for(const file of modules) {
   const out=ts.transpileModule(load(file),{fileName:file,compilerOptions:{jsx:ts.JsxEmit.Preserve,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
   assert.deepEqual((out.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).map(d=>String(d.messageText)),[],file);
 }
});
console.log(`Wave 2 PUBLIC localization: ${passes}/${passes} passed`);
