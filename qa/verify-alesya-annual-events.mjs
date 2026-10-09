/**
 * Regression checks for BELTRIP annual event retrieval; no network/DB needed.
 * Run: node qa/verify-alesya-annual-events.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clientRequire = createRequire(path.join(root, 'client/package.json'));
const ts = clientRequire('typescript');
const data = JSON.parse(fs.readFileSync(path.join(root,'client/src/landing/data/allEvents179.json'),'utf8'));
assert.equal(data.events.length,179);
const src = fs.readFileSync(path.join(root,'client/src/lib/eventKnowledge.ts'),'utf8');
const js = ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const exports = {};
const requireMock = (id) => {
  if (id === '@/landing/data/eventsData') return { allEvents: data.events };
  throw new Error(`Unexpected dependency ${id}`);
};
new Function('exports','require',js)(exports,requireMock);
const { findAnnualEventMatches, buildAnnualEventKnowledgeForAlesya, needsAnnualEventKnowledge } = exports;

const tests = [
  ['Specific name in 2027', () => {
    const hits = findAnnualEventMatches('Расскажи про фестиваль Анимаевка в 2027 году', {startDate:'2027-09-25',endDate:'2027-09-28'});
    assert.equal(hits[0]?.event.sourceIndex,152);
  }],
  ['Specific festival 2024 still discoverable in 2028', () => {
    const hits = findAnnualEventMatches('Что известно про Глушанский хуторок', {startDate:'2028-10-01',endDate:'2028-10-31'});
    assert.equal(hits[0]?.event.sourceIndex,150);
  }],
  ['All 179 records are individually retrievable by full title', () => {
    let misses=[];
    for(const evt of data.events){
      const hits=findAnnualEventMatches(evt.title,{limit:8});
      if(!hits.some(hit => hit.event.id===evt.id)) misses.push([evt.sourceIndex,evt.title,hits.map(h=>h.event.sourceIndex)]);
    }
    if(misses.length) console.log('Unmatched by title',JSON.stringify(misses.slice(0,20),null,2));
    assert.equal(misses.length,0,`${misses.length} titles not retrievable`);
  }],
  ['Historic dates remain edition-specific', () => {
    const result=buildAnnualEventKnowledgeForAlesya('Глушанский хуторок', {startDate:'2027-10-01',endDate:'2027-10-30'});
    assert.match(result,/2024/);
    assert.match(result,/НЕ подтверждают точную дату/);
    assert.doesNotMatch(result,/подтверждённая дата выпуска 2027/);
  }],
  ['No phantom years for events with missing future schedules', () => {
    const result=buildAnnualEventKnowledgeForAlesya('Анимаевка 2030');
    assert.match(result,/событие №152/);
    assert.doesNotMatch(result,/подтверждённая дата выпуска 2030/);
  }],
  ['Festival intent and title both activate event context', () => {
    assert.equal(needsAnnualEventKnowledge('какие фестивали в Могилеве'),true);
    assert.equal(needsAnnualEventKnowledge('Анимаевка'),true);
    assert.equal(needsAnnualEventKnowledge('какая погода сегодня'),false);
  }],
  ['Preserves original 179 source count in knowledge banner', () => {
    assert.match(buildAnnualEventKnowledgeForAlesya('фестиваль Анимаевка'),/179 исследованных карточек/);
  }],
  ['Group chat and legacy chat do not discard Express RAG', () => {
    const group=fs.readFileSync(path.join(root,'client/src/app/api/ai/group-chat/route.ts'),'utf8');
    const legacy=fs.readFileSync(path.join(root,'client/src/app/api/ai/chat/route.ts'),'utf8');
    for (const content of [group,legacy]){
      assert.match(content,/appendRagToSystemPromptWithMeta\(/);
      assert.match(content,/buildAnnualEventKnowledgeForAlesya\(/);
    }
    assert.match(group,/answerAndOptionallyPersist\(/,'security patch from 5bb1e1c must remain');
    assert.match(group,/isRouteReductionRequest\(/,'route security fix must remain');
  }],
];
for(const [label,run] of tests){run();console.log(`PASS ${label}`)}
console.log(`Annual event knowledge QA: ${tests.length}/${tests.length} passed`);
