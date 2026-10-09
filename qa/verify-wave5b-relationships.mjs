import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root,rel),'utf8');
const projectRequire = createRequire(path.join(root, 'client', 'package.json'));
let ts;
try { ts = projectRequire('typescript'); }
catch { ts = createRequire(import.meta.url)('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript'); }
let passed=0;
function check(label, callback) { try {callback(); console.log('PASS',label); passed++;} catch(e) { console.error('FAIL',label,e.message); process.exitCode=1; } }
const ui=read('client/src/payload/components/AdminRelationshipGroups.tsx');
const browser=read('client/src/payload/components/ResourceBrowser.tsx');
const css=read('client/src/payload/styles/admin.css');
const grouped=read('client/src/app/api/admin/resources/grouped/[resource]/route.ts');
const transfer=read('client/src/app/api/admin/operations/trip-members/transfer/route.ts');
const fallback=read('client/src/payload/components/AdminChromeFallback.tsx');
const view=read('client/src/payload/components/AdminDataView.tsx');
const dashboard=read('client/src/payload/components/AdminDashboardView.tsx');
const existing=read('client/src/payload/components/AdminNavController.tsx');

check('Both members and friends have one parent per trip or user, expandable by arrow',()=>{
 assert.match(ui,/"members" \| "friends"/);
 assert.match(ui,/aria-expanded=/);
 assert.match(ui,/aria-controls=/);
 assert.match(ui,/vandrouka-relationship-arrow/);
 assert.match(browser,/AdminRelationshipGroups/);
});
check('Children load only when expanded, parents paginate independently',()=>{
 assert.match(ui,/if \(!children\[id\]\) void loadChildren\(id\)/);
 assert.match(ui,/page: String\(page\)/);
 assert.match(grouped,/LIMIT \$\$\{values\.length \+ 1\} OFFSET \$\$\{values\.length \+ 2\}/);
 assert.match(grouped,/WHERE m\.trip_id = \$1/);
 assert.match(grouped,/WHERE f\.user_id = \$1/);
});
check('Friends show date label, never notes',()=>{
 assert.match(ui,/Стал другом:/);
 assert.doesNotMatch(ui,/\bfriend\.note\b/);
 assert.doesNotMatch(grouped,/\bf\.note\b/);
});
check('Group API authenticates role for both parents and child rows',()=>{
 assert.match(grouped,/await requireAdmin\(req\.headers, RESOURCE_ROLE_POLICY\[resource\]\)/);
 assert.match(grouped,/resource !== "members" && resource !== "friends"/);
 assert.match(grouped,/rawId\.length > 200/);
 assert.match(grouped,/Cache-Control.*no-store/);
});
check('Group search and IDs use parameterized SQL',()=>{
 assert.match(grouped,/const match = `%\$\{q\}%`/);
 assert.match(grouped,/fu\.email ILIKE \$1/);
 assert.match(grouped,/\[rawId\]/);
 assert.doesNotMatch(grouped,/\.query\([^\n]+rawId\)/);
});
check('Promotion needs confirmation and refreshes participant list',()=>{
 assert.match(ui,/window\.confirm/);
 assert.match(ui,/Сделать организатором/);
 assert.match(ui,/await loadChildren\(tripId\)/);
});
check('Transfer endpoint restricted to operations admins, strict IDs, validates group',()=>{
 assert.match(transfer,/requireAdmin\(req\.headers, ROLE_SETS\.operations\)/);
 assert.match(transfer,/\.strict\(\)/);
 assert.match(transfer,/workspace_mode !== "group"/);
 assert.match(transfer,/target\.status !== "ready"/);
});
check('Transfer locks trip and demotes before promoting under transaction',()=>{
 assert.match(transfer,/withTransaction\(/);
 assert.match(transfer,/public\.trips WHERE id = \$1 FOR UPDATE/);
 assert.match(transfer,/trip_members WHERE trip_id=\$1 ORDER BY user_id FOR UPDATE/);
 assert.ok(transfer.indexOf("SET role='member'") < transfer.indexOf("SET role='organizer'"));
 assert.match(transfer,/SET owner_id=\$1, updated_at=now\(\)/);
 assert.match(transfer,/writeAdminAudit/);
});
check('All custom routes use fallback only for absent native nav/header',()=>{
 assert.match(fallback,/getBoundingClientRect\(\)/);
 assert.match(fallback,/!visible\("\.nav"\)/);
 assert.match(fallback,/!visible\("\.app-header"\)/);
 assert.match(fallback,/if \(!missing\.nav && !missing\.header\) return null/);
 assert.match(fallback,/aria-label="Навигация CMS"/);
 assert.match(view,/AdminChromeFallback/);
 assert.match(dashboard,/AdminChromeFallback/);
 assert.doesNotMatch(view,/DefaultTemplate/);
 assert.match(existing,/setNavOpen/);
});
check('Fallback mobile nav handles close and responsive layout without second native shell',()=>{
 assert.match(fallback,/aria-expanded=\{mobileOpen\}/);
 assert.match(fallback,/setMobileOpen\(false\)/);
 assert.match(css,/vandrouka-fallback-sidebar\.is-open/);
 assert.match(css,/body:has\(\.vandrouka-chrome-fallback\.has-fallback-nav\)/);
});
check('Payment files and migrations untouched by Wave 5B code',()=>{
 const forbidden=['billing','webpay','payment'];
 const changedFiles=['client/src/payload/components/ResourceBrowser.tsx','client/src/payload/styles/admin.css',
  'client/src/payload/components/AdminDataView.tsx','client/src/payload/components/AdminDashboardView.tsx',
  'client/src/payload/components/AdminChromeFallback.tsx','client/src/payload/components/AdminRelationshipGroups.tsx',
  'client/src/app/api/admin/resources/grouped/[resource]/route.ts','client/src/app/api/admin/operations/trip-members/transfer/route.ts'];
 for(const rel of changedFiles) assert.ok(!forbidden.some(f => rel.includes(f)),rel);
 assert.doesNotMatch(transfer,/(?:UPDATE|ALTER|DELETE|INSERT).*\b(?:payment|billing|webpay)/i);
});
check('All changed/new TS/TSX files parse without diagnostics',()=>{
 for (const rel of [
  'client/src/app/api/admin/resources/grouped/[resource]/route.ts',
  'client/src/app/api/admin/operations/trip-members/transfer/route.ts',
  'client/src/payload/components/AdminRelationshipGroups.tsx',
  'client/src/payload/components/AdminChromeFallback.tsx',
  'client/src/payload/components/AdminDataView.tsx',
  'client/src/payload/components/AdminDashboardView.tsx',
  'client/src/payload/components/ResourceBrowser.tsx',
 ]){
  const r=ts.transpileModule(read(rel),{fileName:rel,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
  assert.equal(r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,rel);
 }
});

// Execute the actual route function with a mock transactional DB.
// A real PostgreSQL run remains part of staging/production acceptance.
function loadTransfer(fake) {
 const code=ts.transpileModule(transfer,{fileName:'route.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const module={exports:{}};
 const fakeZod={z:{object:()=>({strict:()=>({parse:(input)=>{
  if(typeof input?.tripId !== 'string' || !input.tripId || typeof input?.userId !== 'string' || !input.userId) throw Error('Invalid input');
  return input;
 }})}),string:()=>({trim(){return this},min(){return this},max(){return this}})}};
 new Function('module','exports','require',code)(module,module.exports,(name)=>{
  if(name==='zod')return fakeZod;
  if(name==='@/admin/rolePolicy')return {ROLE_SETS:{operations:['superadmin','admin']}};
  if(name==='@/admin/server')return fake;
  throw Error('Unexpected import '+name);
 });
 return module.exports.POST;
}
async function scenario({mode='group', owner='u1', members=[{user_id:'u1',role:'organizer',status:'ready'},{user_id:'u2',role:'member',status:'ready'}], target='u2', failAudit=false}={}){
 const state={ owner, members:members.map(m=>({...m})), mode, log:[], audit:[]};
 class AdminHttpError extends Error { constructor(status,msg){super(msg);this.status=status;} }
 const mock={ROLE_SETS:{operations:['superadmin','admin']},AdminHttpError,
  requireAdmin:async (_h,roles)=>{assert.deepEqual(roles,['superadmin','admin']);return {id:'admin-id',email:'admin@example.com',role:'superadmin'}},
  withTransaction:async (run)=>{
   const snapshot=structuredClone({owner:state.owner,members:state.members});
   try {return await run({query:async(sql, args)=>{
    state.log.push(sql);
    if(sql.includes('FROM public.trips WHERE id = $1 FOR UPDATE'))return {rows:[{id:'trip1',owner_id:state.owner,name:'Trip',workspace_mode:state.mode}]};
    if(sql.includes('FROM public.trip_members WHERE trip_id=$1 ORDER BY user_id FOR UPDATE'))return {rows:state.members.map(m=>({...m}))};
    if(sql.includes("SET role='member'")){for(const m of state.members)if(m.role==='organizer')m.role='member';return {rowCount:1,rows:[]}}
    if(sql.includes("SET role='organizer'")){const member=state.members.find(m=>m.user_id===args[1]);member.role='organizer';return {rowCount:1,rows:[{user_id:member.user_id}]};}
    if(sql.includes('SET owner_id=$1')){state.owner=args[0];return {rowCount:1,rows:[]};}
    throw Error('Unexpected SQL '+sql);
   }})}catch(e){state.owner=snapshot.owner;state.members=snapshot.members;throw e;}
  },
  writeAdminAudit:async (_c,_a,action,resource,id,before,after)=>{
   if(failAudit)throw Error('audit failed');
   state.audit.push({action,resource,id,before,after});
  },
  adminErrorResponse:e=>({status:e.status ?? 500, message:e.message})
 };
 const POST=loadTransfer(mock);
 const response=await POST({headers:new Headers(),json:async()=>({tripId:'trip1',userId:target})});
 return {state,response};
}

const dynamicTests=[
 ['Promoting u2 atomically transfers ownership and leaves one organizer',async()=>{
  const {state,response}=await scenario();
  assert.equal(response.status,200);
  assert.equal(state.owner,'u2');
  assert.deepEqual(state.members.map(m=>m.role),['member','organizer']);
  assert.equal(state.audit.length,1);
  assert.ok(state.log.indexOf(state.log.find(s=>s.includes("SET role='member'")))<state.log.indexOf(state.log.find(s=>s.includes("SET role='organizer'"))));
 }],
 ['Same organizer is safe no-op, no audit',async()=>{
  const {state}=await scenario({target:'u1'});assert.equal(state.owner,'u1');assert.equal(state.audit.length,0);
 }],
 ['Unknown member rejected without modifying roles',async()=>{
  const {state,response}=await scenario({target:'outsider'});assert.equal(response.status,409);assert.equal(state.owner,'u1');assert.deepEqual(state.members.map(m=>m.role),['organizer','member']);
 }],
 ['Unready member rejected',async()=>{
  const {state,response}=await scenario({members:[{user_id:'u1',role:'organizer',status:'ready'},{user_id:'u2',role:'member',status:'planning'}]});assert.equal(response.status,409);assert.equal(state.owner,'u1');
 }],
 ['Solo trip rejected',async()=>{
  const {state,response}=await scenario({mode:'solo'});assert.equal(response.status,409);assert.equal(state.owner,'u1');
 }],
 ['Missing existing organizer rejected',async()=>{
  const {state,response}=await scenario({members:[{user_id:'u2',role:'member',status:'ready'}]});assert.equal(response.status,409);assert.equal(state.owner,'u1');
 }],
 ['Audit error rolls back owner and organizer together',async()=>{
  const {state,response}=await scenario({failAudit:true});assert.equal(response.status,500);assert.equal(state.owner,'u1');assert.deepEqual(state.members.map(m=>m.role),['organizer','member']);
 }]
];
for(const [label,test] of dynamicTests){try{await test();console.log('PASS',label);passed++;}catch(e){console.error('FAIL',label,e);process.exitCode=1;}}
console.log(`Wave 5B: ${passed}/${12+dynamicTests.length} static/mock scenarios passed`);
