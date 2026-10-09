/** Runtime-style public CMS API tests with mocked Payload/NextResponse/DB.
 * Pure offline Node test, never connects to production.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireClient=createRequire(path.join(root,'client/package.json'));
let ts;
try { ts=requireClient('typescript'); }
catch { ts=createRequire(import.meta.url)(path.join(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'typescript')); }
const source=fs.readFileSync(path.join(root,'client/src/app/api/cms/events/route.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
let reachable=true;
let throwOnFind=false;
let rows=[];
const exports={};
new Function('exports','require',js)(exports,(name)=>{
  if(name==='next/server') return {NextResponse:{json:(body,opts={})=>({body,status:opts.status??200,headers:opts.headers??{}})}};
  if(name==='payload') return {getPayload:async()=>({find:async(args)=>{
    assert.equal(args.collection,'events');
    assert.equal(args.overrideAccess,true);
    assert.ok(args.limit>=179);
    if(throwOnFind) throw new Error('simulated database interruption');
    return {docs:rows};
  }})};
  if(name==='@payload-config') return {default:{}};
  if(name==='../payloadDatabase') return {isPayloadDatabaseReachable:async()=>reachable};
  throw new Error('Unexpected import: '+name);
});
const check=async(name,fn)=>{await fn();console.log('PASS '+name)};
const mk=(slug,status,verified)=>({
  id:slug,slug,title:'Event '+slug,description:'Desc',category:'СОБЫТИЙНЫЙ',status,
  verification_status:verified, image:'/events-all/event-150.jpg',source_year:2024,source_row:150,
  event_date:'2024-10-12',longitude:null,latitude:null,
});
rows=[
  mk('published','published','verified'),
  mk('draft','draft','verified'),
  mk('unchecked','published','needs-review'),
  mk('legacy','archived','historical'),
  mk('archived-reviewed','archived','verified'),
  mk('archived-unchecked','archived','needs-review'),
];
let result=await exports.GET();
await check('published and verified records are public',()=>{
  assert.ok(result.body.events.some(e=>e.id==='published'));
});
await check('drafts do not leak through public API',()=>{
  assert.ok(!result.body.events.some(e=>e.id==='draft'));
});
await check('unverified published events are hidden',()=>{
  assert.ok(!result.body.events.some(e=>e.id==='unchecked'));
});
await check('historical seeds can serve as readonly fallback',()=>{
  assert.ok(result.body.events.some(e=>e.id==='legacy'));
  assert.ok(!result.body.events.some(e=>e.id==='archived-unchecked'));
});
await check('reviewed archived editions stay visible',()=>{
  assert.ok(result.body.events.some(e=>e.id==='archived-reviewed'));
});
await check('null latitude and longitude never become 0,0',()=>{
  const row=result.body.events.find(e=>e.id==='published');
  assert.equal(row.latitude,null);assert.equal(row.longitude,null);
});
await check('source row/year remain available for identity matching',()=>{
  const row=result.body.events.find(e=>e.id==='published');
  assert.equal(row.sourceRow,150);assert.equal(row.sourceYear,2024);
});
await check('response is always no-store',()=>{
  assert.equal(result.headers['Cache-Control'],'no-store');
});
reachable=false;
result=await exports.GET();
await check('database unavailable returns fallback signal, no private data',()=>{
  assert.equal(result.body.available,false);
  assert.deepEqual(result.body.events,[]);
});
reachable=true;
throwOnFind=true;
const originalError=console.error;
console.error=()=>{};
try {result=await exports.GET();} finally {console.error=originalError;}
await check('payload failure falls back rather than exposing SQL/errors',()=>{
  assert.equal(result.status,200);
  assert.equal(result.body.available,false);
  assert.deepEqual(result.body.events,[]);
});
console.log('Wave 2 CMS public API runtime: 10/10 passed');
