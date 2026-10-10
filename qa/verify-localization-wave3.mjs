#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const root = process.cwd();
const file = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const content = JSON.parse(file('client/src/i18n/publicContent.json'));
const tsRequire = createRequire(path.join(root, 'client/package.json'));
let ts;
try { ts = tsRequire('typescript'); }
catch { ts = createRequire(process.execPath)(`../lib/node_modules/typescript`); }
const helperSource = file('client/src/lib/catalogLocalization.ts');
const compiled = ts.transpileModule(helperSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  reportDiagnostics: true,
});
assert.equal(compiled.diagnostics?.length, 0, 'Helper syntax');
const exports = {};
vm.runInNewContext(compiled.outputText, { exports, require(id) { if (id === '@/i18n/publicContent.json') return content; throw new Error('Unexpected import '+id); }, Map, Object, String }, { filename: 'catalogLocalization.js' });
const canonicalId = Object.keys(content.ru.attractions)[0];
const source = content.ru.attractions[canonicalId];
const place = { id: canonicalId, name: source.name, description: source.description, city: source.city, region: source.region, names: { ru: source.name, be: source.name, en: source.name, zh: source.name }, descriptions: { ru: source.description, be: source.description, en: source.description, zh: source.description } };
let checks = 0;
function check(title, fn) { fn(); checks++; console.log('PASS', title); }
check('420 original attractions each have 3 localized names and descriptions', () => {
  assert.equal(Object.keys(content.ru.attractions).length, 420);
  for (const id of Object.keys(content.ru.attractions)) for (const lang of ['be','en','zh']) {
    assert.ok(content[lang].attractions[id]?.name);
    assert.ok(content[lang].attractions[id]?.description);
  }
});
check('standard locale identifiers and Chinese variants', () => {
  assert.equal(exports.catalogLanguage('zh-CN'), 'zh');
  assert.equal(exports.catalogLanguage('be-BY'), 'be');
  assert.equal(exports.catalogLanguage('en-US'), 'en');
  assert.equal(exports.catalogLanguage('ru-RU'), 'ru');
});
check('localized catalog title used if API has Russian placeholder', () => {
  for (const lang of ['be','en','zh']) assert.equal(exports.catalogLocalizedName(place, lang), content[lang].attractions[canonicalId].name);
});
check('localized catalog description used if API has Russian placeholder', () => {
  for (const lang of ['be','en','zh']) assert.equal(exports.catalogLocalizedDescription(place, lang), content[lang].attractions[canonicalId].description);
});
check('database editor translation has priority over legacy dictionary', () => {
  assert.equal(exports.catalogLocalizedName({ ...place, names:{ ...place.names, en: 'Custom editor title' }},'en'), 'Custom editor title');
  assert.equal(exports.catalogLocalizedDescription({ ...place, descriptions: { ...place.descriptions, en: 'An updated description' } }, 'en'), 'An updated description');
});
check('new title avoids outdated canonical translation', () => {
  const updated = { ...place, name: 'Отредактированное название', names: { ru: 'Отредактированное название' }};
  assert.equal(exports.catalogLocalizedName(updated,'en'), 'Отредактированное название');
});
check('new description avoids outdated canonical translation', () => {
  const updated = { ...place, description: 'Редактор добавил новые факты', descriptions: {ru: 'Редактор добавил новые факты'} };
  assert.equal(exports.catalogLocalizedDescription(updated,'en'), 'Редактор добавил новые факты');
});
check('unknown CMS records never inherit a similarly named legacy object', () => {
  const newer = { ...place, id: 'brand-new-place' };
  assert.equal(exports.catalogLocalizedName(newer, 'zh'), newer.name);
});
check('city, region, hours and season translated only when source matches', () => {
  for (const lang of ['en','be','zh']) for (const key of ['city','region','workingHours','bestSeason']) {
    assert.equal(exports.catalogLocalizedMeta({...place, [key]: source[key]}, key, lang), content[lang].attractions[canonicalId][key]);
  }
  assert.equal(exports.catalogLocalizedMeta({...place, city:'Новый город'},'city','en'), 'Новый город');
});
check('city filter label translated without changing canonical query value', () => {
  assert.equal(exports.catalogLocalizedCityLabel(source.city,'en'), content.en.attractions[canonicalId].city);
});
check('English, Belarusian, Chinese localized name search yields canonical id', () => {
  for (const lang of ['en','be','zh']) {
    const name = content[lang].attractions[canonicalId].name;
    assert.ok(exports.matchingCatalogTranslatedIds(name,lang).includes(canonicalId), `${lang} missing`);
  }
});
check('localized query does not expand one character or Russian text', () => {
  assert.equal(exports.matchingCatalogTranslatedIds('a','en').length,0);
  assert.equal(exports.matchingCatalogTranslatedIds('castle','ru').length,0);
});
check('search ID list is capped and known-only', () => {
  const ids = exports.matchingCatalogTranslatedIds('is','en',999);
  assert.ok(ids.length <= 60);
  for(const id of ids) assert.ok(content.ru.attractions[id]);
});
check('catalog screen uses localized title, description, geography, search', () => {
  const src=file('client/src/components/screens/CatalogScreenClient.tsx');
  for(const token of ['catalogLocalizedName(item, locale)', 'catalogLocalizedDescription(item, locale)', 'matchingCatalogTranslatedIds(debouncedSearch, i18n.language)', 'catalogLocalizedCityLabel(value, i18n.language)']) assert.ok(src.includes(token),token);
});
check('trip cards, modal and map use shared localization', () => {
  const src=file('client/src/components/trip-workspace/TripLocationsView.tsx');
  assert.ok(src.includes('catalogDescription(detailPlace, locale)'));
  assert.ok(src.includes('truncateDescription(catalogDescription(place, locale))'));
  assert.ok(file('client/src/components/trip-workspace/TripLocationsCatalogMap.tsx').includes('catalogLocalizedCityLabel(place.city, locale)'));
});
check('catalog hook and map search include translated IDs', () => {
  assert.ok(file('client/src/hooks/useTripWorkspaceSections.ts').includes('matchingCatalogTranslatedIds(q, options?.locale'));
  assert.ok(file('client/src/components/trip-workspace/TripLocationsView.tsx').includes('matchingCatalogTranslatedIds(debouncedQuery, locale)'));
});
check('server honors published and filtered search and binds translated IDs', () => {
  const src=file('server/src/trips/routes/locations.ts');
  for(const token of ["lc.is_active = true", "lc.content_status = 'published'", 'PUBLIC_TOURIST_CANONICAL_SQL', 'HIDDEN_CALENDAR_EVENT_SQL', 'localizedIds.length > 0', 'lc.id = ANY($${params.length}::text[])', 'split(",")', '.slice(0, 60)']) assert.ok(src.includes(token),token);
});
check('all edited TS/TSX parses', () => {
  for(const p of [
    'client/src/lib/catalogLocalization.ts','client/src/lib/catalogLocations.ts',
    'client/src/components/screens/CatalogScreenClient.tsx',
    'client/src/components/trip-workspace/TripLocationsView.tsx',
    'client/src/components/trip-workspace/TripLocationsCatalogMap.tsx',
    'client/src/hooks/useTripWorkspaceSections.ts','server/src/trips/routes/locations.ts'
  ]) {
    const result=ts.transpileModule(file(p), { fileName:p, reportDiagnostics:true, compilerOptions:{ target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext, jsx:ts.JsxEmit.ReactJSX } });
    const issues=(result.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
    assert.equal(issues.length,0,`${p}: ${issues.map(d=>d.messageText).join(';')}`);
  }
});
console.log(`Localization Wave 3: ${checks}/${checks} checks passed`);
