/**
 * Regression tests for CMS published event retrieval, editorial precedence,
 * draft exclusion, fallback, and Alesya knowledge. No live DB required.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireFromClient = createRequire(path.join(root,'client/package.json'));
const ts = (() => {
  try { return requireFromClient('typescript'); }
  catch {
    const globalRoot=execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim();
    return createRequire(import.meta.url)(path.join(globalRoot,'typescript'));
  }
})();
const file = name => fs.readFileSync(path.join(root,name),'utf8');
const sourceData = JSON.parse(file('client/src/landing/data/allEvents179.json'));
assert.equal(sourceData.events.length,179);
function evaluate(fileName, requires) {
  const javascript = ts.transpileModule(file(fileName), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exported = {};
  new Function('exports','require',javascript)(exported, id => {
    if (Object.hasOwn(requires,id)) return requires[id];
    throw new Error(`Unexpected ${fileName} import: ${id}`);
  });
  return exported;
}
const eventsData = evaluate('client/src/landing/data/eventsData.ts',{
  './curatedEvents2024.json':{events:[]},
  './allEvents179.json':sourceData,
  '../lib/calendar':{
    parseCalendarDate:v => /^(\d{4})-(\d{2})-(\d{2})$/.test(v||'') ? new Date(`${v}T12:00:00Z`) : null,
    localCalendarDate:v => v,
  },
});
const annual = evaluate('client/src/lib/eventKnowledge.ts',{
  '@/landing/data/eventsData':eventsData,
});
const base150 = sourceData.events.find(e=>e.sourceIndex===150);
assert.ok(base150);
let checks=0;
const test=(name,fn)=>{fn();checks++;console.log('PASS '+name);};

test('179 verified source records still exist',()=>assert.equal(eventsData.allEvents.length,179));
test('editorial CMS title change matches the canonical source row',()=>{
  const cms={...base150, id:'cms-2024-150',title:'Редакционная версия Глушанского хуторка',description:'Описание от редактора', image:'/uploads/cms/verified.webp', sourceRow:150,sourceYear:2024,status:'published',verificationStatus:'verified'};
  const merged=eventsData.curateCalendarEvents([cms]);
  assert.equal(merged.length,179);
  assert.equal(merged.find(e=>e.sourceIndex===150).title,cms.title);
  assert.equal(merged.find(e=>e.sourceIndex===150).description,cms.description);
  assert.equal(merged.find(e=>e.sourceIndex===150).id,base150.id);
});
test('historical imported archive never overwrites curated content',()=>{
  const cms={...base150,id:'cms-2024-150',title:'Старое название',sourceRow:150,sourceYear:2024,description:'Устарело',image:'/old-placeholder.webp',status:'archived',verificationStatus:'historical'};
  const matched=eventsData.curateCalendarEvents([cms]).find(e=>e.sourceIndex===150);
  assert.equal(matched.description,base150.description);
  assert.equal(matched.image,base150.image);
});
test('new verified published event is returned alongside 179',()=>{
  const item={id:'editor-new', title:'Фестиваль нового огня',description:'Отредактированная публикация',status:'published',verificationStatus:'verified',image:'/uploads/new.jpg',eventDate:'2026-10-10',sourceYear:2026};
  const merged=eventsData.curateCalendarEvents([item]);
  assert.equal(merged.length,180);
  assert.ok(annual.needsAnnualEventKnowledge(item.title,merged));
  assert.equal(annual.findAnnualEventMatches(item.title,{events:merged})[0].event.id,item.id);
});
test('2027 search keeps historical year-specific source date',()=>{
  const text=annual.buildAnnualEventKnowledgeForAlesya('Глушанский хуторок',{startDate:'2027-10-01',endDate:'2027-10-31'});
  assert.match(text,/2024/);
  assert.doesNotMatch(text,/подтверждённая дата выпуска 2027/);
});

const fakeRows=[
  {id:1001,slug:'glusha',title:'Глушанский хуторок — редакция',category:'СОБЫТИЙНЫЙ',description:'Проверенный новый текст',status:'published',verification_status:'verified',source_year:2024,source_row:150,event_date:'2024-10-12',image:'/uploads/real.webp'},
  {id:1002,slug:'new',title:'Фестиваль нового огня',description:'Проверено редактором',status:'published',verification_status:'verified',source_year:2026,event_date:'2026-10-10'},
  {id:1003,slug:'draft',title:'Секретный черновик',status:'draft',verification_status:'verified'},
  {id:1004,slug:'unchecked',title:'Не прошедшее проверку событие',status:'published',verification_status:'needs-review'},
];
let reachable=true;
const repo = evaluate('client/src/lib/alesyaCmsEventContext.ts',{
  'server-only':{},
  'payload':{getPayload:async()=>({find:async()=>({docs:fakeRows})})},
  '@payload-config':{default:{}},
  '@/app/api/cms/payloadDatabase':{isPayloadDatabaseReachable:async()=>reachable},
  '@/landing/data/eventsData':eventsData,
});
const enabled=await repo.readAlesyaPublishedEvents();
assert.equal(enabled.length,180);
assert.equal(enabled.find(e=>e.sourceIndex===150).description,'Проверенный новый текст');
assert.ok(enabled.find(e=>e.id==='new'));
console.log('PASS runtime verified CMS merges and adds event'); checks++;
test('draft and unverified CMS records never appear in assistant knowledge',()=>{
  assert.ok(!enabled.some(e=>e.title==='Секретный черновик'));
  assert.ok(!enabled.some(e=>e.title==='Не прошедшее проверку событие'));
});
reachable=false;
const fallback=await repo.readAlesyaPublishedEvents();
test('database outage preserves 179 baseline source cards',()=>{
  assert.equal(fallback.length,179);
  assert.ok(fallback.find(e=>e.sourceIndex===150));
});
test('both AI routes use live CMS event source and preserve Express RAG',()=>{
  for (const p of ['client/src/app/api/ai/chat/route.ts','client/src/app/api/ai/group-chat/route.ts']) {
    const src=file(p);
    assert.match(src,/readAlesyaPublishedEvents\(/);
    assert.match(src,/events: publishedEvents/);
    assert.match(src,/appendRagToSystemPromptWithMeta\(/);
  }
});
test('public CMS API exposes only reviewed publication rows and stable source identity',()=>{
  const api=file('client/src/app/api/cms/events/route.ts');
  assert.match(api,/sourceRow: getNullableNumber\(row.source_row\)/);
  assert.match(api,/event.verificationStatus === "verified"/);
});
console.log(`CMS → Alesya regression: ${checks}/${checks} passed`);
