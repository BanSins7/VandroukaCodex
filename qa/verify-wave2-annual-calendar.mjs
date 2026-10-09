/** Annual event/edition separation, real behavior (not regex-only checks).
 * No PostgreSQL or network required. Run from repository root.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireClient = createRequire(path.join(root, 'client', 'package.json'));
let ts;
try { ts = requireClient('typescript'); }
catch {
  ts = createRequire(import.meta.url)(path.join(execFileSync('npm', ['root', '-g'], {encoding:'utf8'}).trim(), 'typescript'));
}
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const complete = JSON.parse(read('client/src/landing/data/allEvents179.json'));
const calendar = read('client/src/landing/lib/calendar.ts');
const dateExports = {};
new Function('exports','require',ts.transpileModule(calendar, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(dateExports, (id) => { throw new Error(id); });
const js = ts.transpileModule(read('client/src/landing/data/eventsData.ts'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const exports = {};
new Function('exports','require',js)(exports, (id) => {
  if (id === './curatedEvents2024.json') return {events:[]};
  if (id === './allEvents179.json') return complete;
  if (id === '../lib/calendar') return dateExports;
  throw new Error('Unexpected dependency ' + id);
});
const {
  eventsForCalendarSelectionAcrossYears: select,
  isAnnualSourceEvent,
  eventDateConfirmedForYear,
  annualEventDateNotice,
  curateCalendarEvents,
} = exports;
const check=(name, callback)=>{callback(); console.log('PASS '+name);};
const glusha=complete.events.find(e=>e.sourceIndex===150);
assert.ok(glusha);

check('all 179 are stable recurring source rows', () => {
  assert.equal(complete.events.filter(isAnnualSourceEvent).length,179);
  assert.equal(isAnnualSourceEvent({sourceIndex:180}),false);
});
check('a 2024 date is not a verified 2027 date', () => {
  assert.equal(eventDateConfirmedForYear(glusha,2027),false);
  assert.equal(eventDateConfirmedForYear(glusha,2024),true);
});
check('historic event is discoverable seasonally, not as a confirmed day', () => {
  for (const day of [1,12,28]) {
    const result=select([glusha],new Date(2027,9,day,12));
    assert.equal(result.mode,'seasonal');
    assert.equal(result.events[0]?.sourceIndex,150);
  }
});
check('historic annual event does not turn into a current-year exact occurrence',()=>{
  const a=select([glusha],new Date(2027,9,12,12));
  assert.notEqual(a.mode,'day');
});
check('new verified edition in the selected year retains exact date',()=>{
  const edition={...glusha,id:'glusha-2027',eventDate:'2027-10-12',eventEndDate:null,sourceYear:2027,sourceRow:150,status:'published'};
  const result=select([glusha,edition],new Date(2027,9,12,12));
  assert.equal(result.mode,'day');
  assert.deepEqual(result.events.map(e=>e.id),['glusha-2027']);
});
check('new confirmed edition does not cause duplicate seasonal baseline on other days',()=>{
  const edition={...glusha,id:'glusha-2027',eventDate:'2027-10-19',eventEndDate:null,sourceYear:2027,sourceRow:150,status:'published'};
  const result=select([glusha,edition],new Date(2027,9,12,12));
  assert.ok(!result.events.some(e=>e.id===glusha.id));
  assert.equal(result.mode,'nearest');
  assert.equal(result.events[0]?.id,edition.id);
});
check('month-only uncertain historical event remains seasonal',()=>{
  const monthOnly={...glusha,id:'month',eventDate:null,eventEndDate:null,monthIndex:3,sourceDateRaw:'апрель',dateLabel:'апрель'};
  const result=select([monthOnly],new Date(2031,3,9,12));
  assert.equal(result.mode,'seasonal');
  assert.equal(result.events[0]?.id,'month');
});
check('cross-year festival still appears in both historic months',()=>{
  const cross={...glusha,id:'cross',eventDate:'2024-12-31',eventEndDate:'2025-01-02',sourceYear:2024};
  assert.equal(select([cross],new Date(2030,11,2,12)).mode,'seasonal');
  assert.equal(select([cross],new Date(2030,0,2,12)).mode,'seasonal');
  assert.equal(select([cross],new Date(2030,1,2,12)).events.length,0);
});
check('non-series published CMS event is not treated as an annual festival',()=>{
  const oneOff={...glusha,id:'new-cms-event',sourceIndex:undefined,sourceRow:undefined,sourceYear:2024,eventDate:'2024-10-12',status:'published'};
  assert.equal(select([oneOff],new Date(2027,9,12,12)).events.length,0);
});
check('category filter and limit still apply',()=>{
  const originals=[glusha,{...glusha,id:'another',sourceIndex:151,sourceRow:151,category:'СПОРТИВНЫЙ'}];
  assert.equal(select(originals,new Date(2027,9,2,12),[],1).events.length,1);
  assert.equal(select(originals,new Date(2027,9,2,12),['heritage']).events.length,1);
});
check('a reviewed CMS edition still merges by canonical identity',()=>{
  const cms={...glusha,id:'edited',status:'published',verificationStatus:'verified',sourceYear:2024,sourceRow:150,title:'Отредактированный Глушанский хуторок'};
  const merged=curateCalendarEvents([cms]);
  assert.equal(merged.length,179);
  assert.equal(merged.find(e=>e.sourceIndex===150).title,cms.title);
});
check('annual-date notice available in four supported languages',()=>{
  for (const locale of ['ru','en','be','zh']) assert.ok(annualEventDateNotice(locale).length>8);
});
check('all user calendar surfaces expose a notice about unconfirmed dates',()=>{
  for(const f of [
    'client/src/landing/components/EventsSection.tsx',
    'client/src/landing/pages/Events.tsx',
    'client/src/landing/pages/EventDetail.tsx',
    'client/src/components/screens/DashboardEventsScreen.tsx',
  ]) assert.match(read(f),/annualEventDateNotice\(/,f);
});
check('route insertion still enforces true edition date overlap',()=>{
  assert.match(read('client/src/lib/calendarEventRoute.ts'),/if \(date > eventEnd \|\| date > tripEnd\) throw new Error\("EVENT_OUTSIDE_TRIP"\)/);
});
check('event detail map link rejects missing/non-Belarus coordinates',()=>{
  assert.match(read('client/src/landing/pages/EventDetail.tsx'),/const mapLink = eventHasRouteCoordinates\(sourceEvent\)/);
});
console.log('Wave 2 annual calendar: 15/15 passed');
