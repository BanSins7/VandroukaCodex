#!/usr/bin/env node
/** Calendar localization regression: verifies 179 IDs and translation guards. */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const root = process.cwd();
const load = rel => fs.readFileSync(path.join(root,rel),'utf8');
const originals = JSON.parse(load('client/src/landing/data/allEvents179.json')).events;
const data = JSON.parse(load('client/src/i18n/calendarEvents179.json'));
const rows = data.events;
const LANGUAGES = ['be','en','zh'];
let total = 0;
function test(label, verify) { verify(); total++; console.log('PASS', label); }
const baseRequire = createRequire(path.join(root,'client/package.json'));
let ts;
try { ts = baseRequire('typescript'); }
catch { ts = createRequire(process.execPath)('../lib/node_modules/typescript'); }
function compile(file, requireModule) {
 const output = ts.transpileModule(load(file),{ compilerOptions:{ module: ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true },reportDiagnostics:true });
 assert.equal(output.diagnostics?.length,0,`${file}: typescript syntax`);
 const exports={};
 vm.runInNewContext(output.outputText,{
  exports, require: requireModule, String, Object, Date, RegExp, Set, Math, Number, Intl, console,
 },{filename:file});
 return exports;
}
const normalized = locale => ['ru','be','en','zh'].includes(String(locale).split('-')[0]) ? String(locale).split('-')[0] : 'ru';
const localeModule = {normalizeAppLocale: normalized};
const runtime = compile('client/src/i18n/eventLocalization179.ts',id=>{
 if(id==='./calendarEvents179.json')return data;
 if(id==='./locales')return localeModule;
 throw Error(`Unexpected localization import: ${id}`);
});
const calendar = compile('client/src/landing/lib/calendar.ts',id=>{
 if(id==='@/i18n/locales')return localeModule;
 throw Error(`Unexpected calendar import: ${id}`);
});

test('179 events retain unique canonical IDs and exact source titles',()=>{
 assert.equal(originals.length,179);
 assert.equal(Object.keys(rows).length,179);
 assert.equal(new Set(originals.map(e=>e.id)).size,179);
 for(const original of originals) assert.equal(rows[original.id]?.source.title,original.title,original.id);
});
test('all 179 cards have translated nonempty titles in three languages',()=>{
 for(const original of originals) for(const lang of LANGUAGES) {
  const value=rows[original.id]?.translations[lang]?.title;
  assert.ok(typeof value==='string' && value.trim(),`${original.id} ${lang}`);
  assert.ok(!/^TODO|^\[\s*TRANSLATE\s*\]/i.test(value));
 }
});
test('localized card titles change on the first and last event',()=>{
 for(const original of [originals[0],originals[178]])for(const lang of LANGUAGES){
  const got=runtime.localizeVerifiedCalendarEvent(original,lang);
  assert.equal(got.title,rows[original.id].translations[lang].title);
 }
});
test('the first 80 events have descriptions, locations, and organizers in each language',()=>{
 for(const original of originals.slice(0,80))for(const lang of LANGUAGES)for(const key of ['description','location','organizer']) {
  assert.ok(rows[original.id].translations[lang][key]?.trim(),`${original.id} ${lang} ${key}`);
  assert.equal(rows[original.id].source[key],original[key]);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[key],rows[original.id].translations[lang][key]);
 }
});
test('later descriptions (081-179) are not fabricated or marked as translated',()=>{
 for(const original of originals.slice(80))for(const lang of LANGUAGES) {
  assert.ok(!rows[original.id].translations[lang].description,`${original.id}: unreviewed desc`);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).description, original.description);
 }
});
test('Russian canonical event content is untouched',()=>{
 for(const original of originals.slice(0,80)) {
  const result=runtime.localizeVerifiedCalendarEvent(original,'ru');
  assert.equal(result,original);
 }
});
test('localization changes no non-display event metadata',()=>{
 for(const original of originals)for(const lang of LANGUAGES){
  const result=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const key of ['id','image','eventDate','eventEndDate','latitude','longitude','status','sourceYear','verificationStatus','phone','email','link'])
   assert.equal(result[key],original[key],`${key}: ${original.id} ${lang}`);
 }
});
test('category taxonomy covers every live category',()=>{
 for(const original of originals)for(const lang of LANGUAGES)
  assert.notEqual(runtime.translateEventCategory(original.category,lang),original.category,`${original.id} ${lang}`);
});
test('all 11 canonical category labels have intentional translations',()=>{
 for(const cat of ['АКТИВНЫЙ','СПОРТИВНЫЙ','СОБЫТИЙНЫЙ','РЕЛИГИОЗНЫЙ','ОХОТНИЧИЙ','ОБРАЗОВАТЕЛЬНЫЙ','ИСТОРИКО-КУЛЬТУРНЫЙ','ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ','АГРОЭКОТУРИЗМ','ГАСТРОНОМИЧЕСКИЙ','ЭКОЛОГИЧЕСКИЙ','ПРОМЫШЛЕННЫЙ'])for(const lang of LANGUAGES)
  assert.ok(runtime.translateEventCategory(cat,lang) && runtime.translateEventCategory(cat,lang)!==cat);
});
test('translated descriptions (021-080) follow the exact canonical source snapshot',()=>{
 for(const original of originals.slice(20,80)) for(const lang of LANGUAGES){
  const row=rows[original.id];
  for(const field of ['description','location','organizer']){
   assert.equal(row.source[field],original[field],`${original.id} source ${field}`);
   assert.ok(typeof row.translations[lang][field]==='string' && row.translations[lang][field].length>3,`${original.id} ${lang} ${field}`);
   assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[field],row.translations[lang][field]);
  }
 }
});
test('batch 041–060 has complete descriptions, locations and organizers in every locale',()=>{
 for(const original of originals.slice(40,60))for(const lang of LANGUAGES)for(const field of ['description','location','organizer']){
  const translated=rows[original.id].translations[lang][field];
  assert.ok(typeof translated==='string'&&translated.length>4,`${original.id} ${lang} ${field}`);
  assert.equal(rows[original.id].source[field],original[field]);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[field],translated);
 }
});
test('batch 041–060 retains caveats and rejects stale CMS field edits',()=>{
 for(const id of [44,60])for(const lang of LANGUAGES){
  const original=originals[id-1]; const changed={...original,location:'Новая площадка из CMS'};
  assert.equal(runtime.localizeVerifiedCalendarEvent(changed,lang).location,changed.location);
  assert.equal(runtime.localizeVerifiedCalendarEvent(changed,lang).description,rows[original.id].translations[lang].description);
 }
 const sixty=originals[59];
 for(const lang of LANGUAGES){
  const text=rows[sixty.id].translations[lang].description;
  assert.match(text,lang==='zh'?/(尚未.*2024|2024.*尚未)/:lang==='en'?/2024.*not been found/:/2024.*не знойдзена/);
  assert.match(text,/2012/);
 }
});
test('editor-modified source title prevents stale localization',()=>{
 const original=originals[0]; const edited={...original,title:'Отредактированное событие'};
 const result=runtime.localizeVerifiedCalendarEvent(edited,'en');
 assert.equal(result.title,edited.title);assert.equal(result.description,edited.description);
});
test('editor-modified description does not get overwritten by stale description translation',()=>{
 const edited={...originals[0],description:'Изменённые правила посещения'};
 const result=runtime.localizeVerifiedCalendarEvent(edited,'en');
 assert.equal(result.title,rows[edited.id].translations.en.title);
 assert.equal(result.description,edited.description);
});
test('new batch rejects stale descriptions independently of titles',()=>{
 const original=originals[25];
 const edited={...original,description:'CMS обновил условия проведения мероприятия'};
 const actual=runtime.localizeVerifiedCalendarEvent(edited,'zh');
 assert.equal(actual.title,rows[edited.id].translations.zh.title);
 assert.equal(actual.description,edited.description);
 assert.equal(actual.location,rows[edited.id].translations.zh.location);
});
test('editor-modified location and organizer remain unchanged',()=>{
 const edited={...originals[0],location:'Новый адрес',organizer:'Новый организатор'};
 const result=runtime.localizeVerifiedCalendarEvent(edited,'zh');
 assert.equal(result.location,'Новый адрес');assert.equal(result.organizer,'Новый организатор');
});
test('unknown CMS event receives category translation but no accidental event copy',()=>{
 const original={...originals[0],id:'new-cms-event'};
 const result=runtime.localizeVerifiedCalendarEvent(original,'be');
 assert.equal(result.title,original.title);
 assert.equal(result.description,original.description);
 assert.notEqual(result.category,original.category);
});
test('all 27 editorial date qualifications have faithful translated labels',()=>{
 const withNotes=originals.filter(e=>rows[e.id].source.dateLabel);
 assert.equal(withNotes.length,27);
 for(const original of withNotes) for(const lang of LANGUAGES) {
  const translation=rows[original.id].translations[lang].dateLabel;
  assert.ok(translation?.trim());
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).dateLabel,translation);
 }
});
test('unconfirmed dates are never invented or converted into ISO dates',()=>{
 for(const original of originals.filter(e=>!e.eventDate)) {
  for(const lang of LANGUAGES) {
   const localized=runtime.localizeVerifiedCalendarEvent(original,lang);
   assert.equal(localized.eventDate,null);
   if(localized.dateLabel) assert.equal(calendar.formatEventDate(localized,lang+'-BY'),localized.dateLabel);
  }
 }
});
test('translated date notes preserve the conditional caveat even with an ISO date',()=>{
 for(const number of [23,28,44,71,97,173])for(const lang of LANGUAGES){
  const original=originals[number-1];const localized=runtime.localizeVerifiedCalendarEvent(original,lang);
  assert.equal(calendar.formatEventDate(localized,lang+'-BY'),rows[original.id].translations[lang].dateLabel);
 }
});
test('ordinary ISO dates use native date formatting for three languages',()=>{
 for(const lang of LANGUAGES){
  const evt=runtime.localizeVerifiedCalendarEvent(originals[0],lang);
  const text=calendar.formatEventDate(evt,{be:'be-BY',en:'en-US',zh:'zh-CN'}[lang]);
  assert.ok(text && !text.includes('январ'), `${lang}: ${text}`);
 }
});
test('numeric ticket prices are not converted or invented',()=>{
 for(const original of originals.filter(e=>/^\d+ BYN$/.test(e.price??'')))for(const lang of LANGUAGES)
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).price,original.price);
});
test('known free ticket labels are translated',()=>{
 const example=originals.find(e=>e.price==='Бесплатно');
 assert.ok(example);
 assert.equal(runtime.localizeVerifiedCalendarEvent(example,'be').price,'Бясплатна');
 assert.equal(runtime.localizeVerifiedCalendarEvent(example,'en').price,'Free');
 assert.equal(runtime.localizeVerifiedCalendarEvent(example,'zh').price,'免费');
});
test('new localization adapter is wired to all public calendar entry points',()=>{
 const publicContent=load('client/src/i18n/publicContent.ts');
 assert.ok(publicContent.includes('localizeVerifiedCalendarEvent(withLegacyTranslation, locale)'));
 assert.ok(publicContent.includes('translateEventCategory(EVENT_CATEGORY_SOURCE[category], locale)'));
 for(const file of ['client/src/landing/pages/EventDetail.tsx','client/src/landing/pages/Events.tsx','client/src/landing/components/EventsSection.tsx','client/src/components/screens/DashboardEventsScreen.tsx'])
  assert.ok(load(file).includes('localizeEvent('),file);
});
test('SEO event detail uses same translated event title and description',()=>{
 assert.ok(load('client/src/app/(landing)/event/[id]/page.tsx').includes('localizeEvent(source, locale)'));
});

test('batch 061–080 has complete descriptions, locations and organizers in each locale',()=>{
 for(const original of originals.slice(60,80))for(const lang of LANGUAGES)for(const field of ['description','location','organizer']){
  const translated=rows[original.id].translations[lang][field];
  assert.ok(typeof translated==='string' && translated.length>12,`${original.id} ${lang} ${field}`);
  assert.equal(rows[original.id].source[field],original[field]);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[field],translated);
 }
});
test('batch 061–080 retains 2024 uncertainty for Mir Castle and Pavlovsky Karavay',()=>{
 for(const index of [71,74,78]){
  const original=originals[index];
  for(const lang of LANGUAGES){
   const current=rows[original.id].translations[lang].description;
   assert.ok(current.includes('2024'));
   if(lang==='en') assert.match(current,index===78?/different project|distinct/i:/(not|could not|unconfirmed|no reliable)/i);
   if(lang==='be') assert.match(current,index===78?/(іншы праект|не падмяняе)/i:/(не ўдалося|не пацверджан)/i);
   if(lang==='zh') assert.match(current,/(没有|未能|未|不能|并非|未经)/);
   const changed={...original,description:'Обновлённый текст из CMS'};
   assert.equal(runtime.localizeVerifiedCalendarEvent(changed,lang).description,changed.description);
  }
 }
});
test('batch 061–080 does not modify earlier translated rows or later title-only rows',()=>{
 for(const original of originals.slice(0,60))for(const lang of LANGUAGES)
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).description,rows[original.id].translations[lang].description);
 for(const original of originals.slice(80))for(const lang of LANGUAGES)
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).description,original.description);
});

console.log(`\nLOCALIZATION WAVE 4: ${total}/${total} checks passed`);
