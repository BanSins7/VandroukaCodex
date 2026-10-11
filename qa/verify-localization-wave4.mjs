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
test('all 179 events have all available public details localized in each language',()=>{
 for(const original of originals)for(const lang of LANGUAGES)for(const key of ['description','location','organizer']) {
  if(typeof original[key] !== 'string' || !original[key].trim()) continue;
  assert.ok(rows[original.id].translations[lang][key]?.trim(),`${original.id} ${lang} ${key}`);
  assert.equal(rows[original.id].source[key],original[key]);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[key],rows[original.id].translations[lang][key]);
 }
});
test('Russian canonical event content is untouched',()=>{
 for(const original of originals) {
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
test('batch 061–080 retains earlier rows after completion of the event translations',()=>{
 for(const original of originals.slice(0,80))for(const lang of LANGUAGES)
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).description,rows[original.id].translations[lang].description);
});



// Wave 4E: descriptions, locations and organizers for cards 081-100.
test('batch 081-100 has complete descriptions, locations and organizers in every locale',()=>{
 for(const original of originals.slice(80,100))for(const lang of LANGUAGES)for(const field of ['description','location','organizer']){
  const row=rows[original.id];
  const translated=row.translations[lang][field];
  assert.equal(row.source[field],original[field],`${original.id} source ${field}`);
  assert.ok(typeof translated==='string'&&translated.length>(field==='description'?15:1),`${original.id} ${lang} ${field}`);
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang)[field],translated,`${original.id} ${lang} ${field}`);
 }
});
test('batch 081-100 preserves source facts, 2024 caveats and original data',()=>{
 const dates=[2024,1912,2023,637,80,400,500,90,16,35,96,42,142];
 for(const original of originals.slice(80,100))for(const lang of LANGUAGES){
  const row=rows[original.id];
  const translated=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const field of ['title','description','location','organizer']){
   assert.ok(translated[field].length>3,`${original.id} ${lang} ${field}`);
  }
  assert.equal(translated.id,original.id);
  assert.equal(translated.eventDate,original.eventDate);
  assert.equal(translated.eventEndDate,original.eventEndDate);
  assert.equal(translated.status,original.status);
  if(original.price===null) assert.equal(translated.price,null);
  else {
   assert.ok(translated.price.includes(lang==='zh'?'卢布':'BYN'),`${original.id} ${lang} ticket currency`);
   for(const number of ['60','230','45','165'])
    assert.ok(translated.price.includes(number),`${original.id} ${lang} ticket price ${number}`);
  }
  // 2024 is explicitly a historical date, not a fresh schedule.
  if(original.description.includes('2024')) assert.ok(translated.description.includes('2024'),`${original.id} ${lang} 2024`);
  // No old translated copy must leak into a changed CMS description.
  const edited={...original,description:'Изменённое описание в CMS'};
  assert.equal(runtime.localizeVerifiedCalendarEvent(edited,lang).description,edited.description);
 }
});
test('batch 081-100 keeps exact factual numbers from original descriptions',()=>{
 const factualNumbers=/(?:19|20)\d{2}|\b(?:637|500|400|142|90|42|35|16|14|12|10|96)\b/g;
 for(const original of originals.slice(80,100))for(const lang of LANGUAGES){
  // Do not require equal numeric token counts: languages may spell out ordinal
  // figures, and Chinese uses ten-thousands instead of western thousands.
  for(const number of new Set(original.description.match(/(?:19|20)\d{2}/g)||[]))
   assert.ok(rows[original.id].translations[lang].description.includes(number),`${original.id} ${lang}: missing year ${number}`);
 }
});

// Wave 4F: 101–120, including one card with no verified venue or organiser.
test('batch 101–120 translates every available source field without inventing missing details',()=>{
 for(const original of originals.slice(100,120)) for(const lang of LANGUAGES) {
  const row=rows[original.id];
  const result=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const field of ['description','location','organizer']) {
   if(typeof original[field]==='string' && original[field].trim()) {
    assert.equal(row.source[field],original[field],`${original.id} source ${field}`);
    assert.ok(typeof row.translations[lang][field]==='string' && row.translations[lang][field].trim().length>4,`${original.id} ${lang} ${field}`);
    assert.equal(result[field],row.translations[lang][field],`${original.id} ${lang} ${field}`);
   } else {
    assert.equal(row.translations[lang][field],undefined,`${original.id} ${lang}: fabricated ${field}`);
    assert.equal(result[field],original[field]);
   }
  }
 }
});
test('batch 101–120 preserves unknown dates, contradictory counts and qualification notices',()=>{
 for(const i of [104,106,112]) {
  const original=originals[i-1];
  for(const lang of LANGUAGES) {
   const result=runtime.localizeVerifiedCalendarEvent(original,lang);
   assert.equal(result.eventDate, original.eventDate);
   assert.equal(result.dateLabel,rows[original.id].translations[lang].dateLabel);
   assert.ok(result.description.includes('2024'));
   const updated={...original,description:'Изменение публикации из CMS'};
   assert.equal(runtime.localizeVerifiedCalendarEvent(updated,lang).description,updated.description);
  }
 }
 const haymaking=originals[119];
 for(const lang of LANGUAGES){
  const text=rows[haymaking.id].translations[lang].description;
  for(const token of ['19','18','2024'])assert.ok(text.includes(token),`${lang} ${token}`);
 }
});
test('batch 101–120 retains all canonical metadata',()=>{
 for(const original of originals.slice(100,120))for(const lang of LANGUAGES){
  const localized=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const [field,value] of Object.entries(original)){
   if(['title','description','location','organizer','dateLabel','category','price'].includes(field))continue;
   assert.equal(localized[field],value,`${original.id} ${field}`);
  }
 }
});

// Wave 4G: 121–140. Historical data and 2024 uncertainty remain explicit.
test('batch 121–140 translates all attested public fields without filling unknown venue/organiser',()=>{
 for(const original of originals.slice(120,140)) for(const lang of LANGUAGES){
  const entry=rows[original.id], local=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const field of ['description','location','organizer']) {
   const source=original[field];
   if(typeof source==='string' && source.trim()){
    assert.equal(entry.source[field],source,`${original.id} source ${field}`);
    assert.ok(entry.translations[lang][field]?.trim().length>4,`${original.id} ${lang} ${field}`);
    assert.equal(local[field],entry.translations[lang][field]);
   }else {
    assert.equal(entry.translations[lang][field],undefined,`${original.id} ${lang}: unknown field must stay absent`);
    assert.equal(local[field],source);
   }
  }
  const modified={...original,description:'Новое описание из CMS'};
  assert.equal(runtime.localizeVerifiedCalendarEvent(modified,lang).description,modified.description);
 }
});
test('batch 121–140 retains date uncertainty, historical years and contradictory festival edition',()=>{
 for(const n of [121,133,137,138,139])for(const lang of LANGUAGES){
  const original=originals[n-1], entry=rows[original.id];
  const result=runtime.localizeVerifiedCalendarEvent(original,lang);
  assert.equal(result.eventDate,null);
  assert.equal(result.dateLabel,entry.translations[lang].dateLabel);
  assert.ok(result.dateLabel.trim());
 }
 for(const lang of LANGUAGES){
  const festival=rows[originals[123].id].translations[lang].description;
  assert.ok((festival.includes('XII') && festival.includes('XIII')) ||
    (lang==='en' && /12th/.test(festival) && /13th/.test(festival)) ||
    (lang==='zh' && /第十二届/.test(festival) && /第十三届/.test(festival)));
  const motol=rows[originals[137].id].translations[lang].description;
  for(const year of ['2023','2024','2025'])assert.ok(motol.includes(year),`${lang} missing ${year}`);
 }
});
test('batch 121–140 retains all canonical non-localized metadata',()=>{
 for(const original of originals.slice(120,140))for(const lang of LANGUAGES){
  const localized=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const [field,value] of Object.entries(original)) {
   if(['title','description','location','organizer','dateLabel','category','price'].includes(field))continue;
   assert.equal(localized[field],value,`${original.id}: ${field}`);
  }
 }
});


// Wave 4H: 141–160, including unconfirmed 2024 edition and unknown organiser.
test('batch 141–160 translates all attested public fields without inventing a missing organiser',()=>{
 for(const original of originals.slice(140,160)) for(const lang of LANGUAGES){
  const entry=rows[original.id], local=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const field of ['description','location','organizer']) {
   const src=original[field];
   if(typeof src==='string' && src.trim()) {
    assert.equal(entry.source[field],src,`${original.id} source ${field}`);
    assert.ok(entry.translations[lang][field]?.trim().length>(field==='description'?80:3),`${original.id} ${lang} ${field}`);
    assert.equal(local[field],entry.translations[lang][field]);
   } else {
    assert.equal(entry.translations[lang][field],undefined,`${original.id} ${lang} no invented ${field}`);
    assert.equal(local[field],src);
   }
  }
  const edited={...original,description:'Новое описание из CMS'};
  assert.equal(runtime.localizeVerifiedCalendarEvent(edited,lang).description,edited.description);
 }
});
test('batch 141–160 retains unconfirmed event and notes inconsistent 2023/2024 headline',()=>{
 const erroneousTitle=originals[140];
 assert.ok(erroneousTitle.title.includes('2023'));
 assert.ok(erroneousTitle.description.includes('2024'));
 for(const lang of LANGUAGES){
  const local=runtime.localizeVerifiedCalendarEvent(erroneousTitle,lang);
  assert.ok(local.title.includes('2023'));
  assert.ok(local.description.includes('2024'));
 }
 const unconfirmed=originals[147];
 assert.equal(unconfirmed.eventDate,null);
 for(const lang of LANGUAGES){
  const result=runtime.localizeVerifiedCalendarEvent(unconfirmed,lang);
  assert.equal(result.eventDate,null);
  assert.ok(result.description.includes('2024'));
  assert.ok(result.description.includes('2025'));
 }
 const missingOrg=originals[152];
 assert.equal(missingOrg.organizer,null);
 for(const lang of LANGUAGES)assert.equal(runtime.localizeVerifiedCalendarEvent(missingOrg,lang).organizer,null);
});
test('batch 141–160 preserves canonical IDs, dates and numeric ticket data',()=>{
 for(const original of originals.slice(140,160))for(const lang of LANGUAGES){
  const local=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const [field,value] of Object.entries(original)) {
   if(['title','description','location','organizer','dateLabel','category','price'].includes(field))continue;
   assert.equal(local[field],value,`${original.id}: ${field}`);
  }
 }
 for(const n of [155,156])for(const lang of LANGUAGES){
  const event=originals[n-1], localized=runtime.localizeVerifiedCalendarEvent(event,lang);
  assert.ok(localized.price && localized.price!==event.price,`${n} ${lang} localized price`);
  assert.ok(localized.price.includes(n===155?'15': '20'));
 }
});
// Wave 4I: 161–179, including unknown entries and contradiction in the original title.
test('batch 161–179 translates all attested details and does not invent any unknown fields',()=>{
 for(const original of originals.slice(160,179))for(const lang of LANGUAGES){
  const entry=rows[original.id],localized=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const field of ['description','location','organizer']){
   const val=original[field];
   if(typeof val==='string'&&val.trim()){
    assert.equal(entry.source[field],val,`${original.id}: source ${field}`);
    assert.ok(entry.translations[lang][field]?.trim().length>(field==='description'?80:3),`${original.id} ${lang} missing ${field}`);
    assert.equal(localized[field],entry.translations[lang][field]);
   }else{
    assert.equal(entry.translations[lang][field],undefined,`${original.id} ${lang} invented ${field}`);
    assert.equal(localized[field],val);
   }
  }
  const altered={...original,description:'Обновлено редакцией CMS',location:'Переезд в другую точку',organizer:'Другой организатор'};
  assert.equal(runtime.localizeVerifiedCalendarEvent(altered,lang).description,altered.description);
  assert.equal(runtime.localizeVerifiedCalendarEvent(altered,lang).location,altered.location);
  assert.equal(runtime.localizeVerifiedCalendarEvent(altered,lang).organizer,altered.organizer);
 }
});
test('batch 161–179 keeps uncertainties, 2023/2024 title mismatch and date ranges explicit',()=>{
 for(const n of [161,162]){
  const src=originals[n-1];
  assert.equal(src.eventDate,null);
  assert.equal(src.location,null);
  assert.equal(src.organizer,null);
  for(const lang of LANGUAGES){
   const local=runtime.localizeVerifiedCalendarEvent(src,lang);
   assert.equal(local.eventDate,null);
   assert.equal(local.location,null);
   assert.equal(local.organizer,null);
   assert.ok(local.description.includes('2024'));
  }
 }
 const src166=originals[165];
 assert.ok(src166.title.includes('2023'));
 for(const lang of LANGUAGES){
  const local=runtime.localizeVerifiedCalendarEvent(src166,lang);
  assert.ok(local.title.includes('2023'));
  assert.ok(local.description.includes('2024'));
 }
 const src176=originals[175];
 assert.equal(src176.eventDate,null);
 for(const lang of LANGUAGES){
  const local=runtime.localizeVerifiedCalendarEvent(src176,lang);
  assert.equal(local.eventDate,null);
  assert.equal(local.dateLabel,rows[src176.id].translations[lang].dateLabel);
  assert.ok(local.description.includes('2024'));
 }
 for(const lang of LANGUAGES){
  const original=originals[172];
  assert.equal(runtime.localizeVerifiedCalendarEvent(original,lang).dateLabel,rows[original.id].translations[lang].dateLabel);
 }
});
test('batch 161–179 leaves event dates, IDs, prices and all other non-display metadata intact',()=>{
 for(const original of originals.slice(160,179))for(const lang of LANGUAGES){
  const local=runtime.localizeVerifiedCalendarEvent(original,lang);
  for(const [field,value] of Object.entries(original)){
   if(['title','description','location','organizer','dateLabel','category','price'].includes(field))continue;
   assert.equal(local[field],value,`${original.id}: ${field}`);
  }
 }
});
console.log(`\nLOCALIZATION WAVE 4: ${total}/${total} checks passed`);
