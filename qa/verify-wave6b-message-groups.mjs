import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');
const require = createRequire(import.meta.url);
let ts;
try { ts=require('typescript'); } catch { ts=require(path.join(root,'client/node_modules/typescript')); }
let passed=0, failed=0;
async function check(name,fn) {
  try { if (!(await fn())) throw new Error('Assertion failed'); console.log('PASS',name); passed++; }
  catch(error) { console.error('FAIL',name,error.message); failed++; }
}
const route = read('client/src/app/api/admin/resources/grouped/[resource]/route.ts');
const browser = read('client/src/payload/components/ResourceBrowser.tsx');
const groups = read('client/src/payload/components/AdminMessageGroups.tsx');
const style = read('client/src/payload/styles/admin.css');
const moderate = read('client/src/app/api/admin/moderation/messages/[id]/route.ts');
const resources = read('client/src/admin/resources.ts');
const roles = read('client/src/admin/rolePolicy.ts');

await check('Messages appear as groups, not a flat table',()=>browser.includes('AdminMessageGroups') && browser.includes('resource === "messages" && <AdminMessageGroups') && browser.includes('resource === "members" || resource === "friends" || resource === "messages"'));
await check('Existing CSV export remains available',()=>browser.includes('Экспорт CSV') && resources.includes('messages: {') && resources.includes('SELECT m.id, t.name AS trip'));
await check('Grouped messages use strict moderation role policy',()=>route.includes('RESOURCE_ROLE_POLICY[resource]') && roles.includes('messages: ROLE_SETS.moderation'));
await check('Parent and child pagination are independent',()=>groups.includes('const [page, setPage]') && groups.includes('childPages') && groups.includes('page: String(childPage)') && route.includes('const limit = rawId ? 50 : 30'));
await check('Grouped API restricts children to requested trip',()=>route.includes('WHERE m.trip_id = $${searchValues.length + 1}') && route.includes('JOIN public.trips t ON t.id=m.trip_id'));
await check('Search filters both groups and their messages using parameters',()=>route.includes('t.name ILIKE $1 OR m.text ILIKE $1') && route.includes('const searchValues = q ? [`%${q}%`] : []'));
await check('Stable newest-first ordering and correct parent count',()=>route.includes('ORDER BY m.created_at DESC, m.id DESC') && route.includes('count(DISTINCT m.trip_id)::int AS total'));
await check('Hidden messages remain accessible for review and restoration',()=>!route.includes('NOT m.is_deleted') && groups.includes('message.is_deleted ? "Восстановить" : "Скрыть"'));
await check('Messages are rendered as text, never parsed as HTML',()=>groups.includes('{message.text ||') && !groups.includes('dangerouslySetInnerHTML'));
await check('JSON view and action are available inside each group',()=>groups.includes('setSelectedJson(message)') && groups.includes('JSON.stringify(selectedJson, null, 2)') && groups.includes('createPortal('));
await check('Errors share the dismissible Wave 6A popup',()=>groups.includes('useAdminToast') && groups.includes('<AdminToast toast={toast}') && !groups.includes('vandrouka-admin-error'));
await check('Modifying the group does not change the existing moderation handler',()=>moderate.includes('withTransaction(') && moderate.includes('writeAdminAudit(') && groups.includes('/api/admin/moderation/messages/'));
await check('All new TS/TSX sources parse',()=>['client/src/app/api/admin/resources/grouped/[resource]/route.ts','client/src/payload/components/ResourceBrowser.tsx','client/src/payload/components/AdminMessageGroups.tsx'].every(p => !ts.transpileModule(read(p),{fileName:p,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).diagnostics?.length));
await check('Responsive grouped message CSS exists',()=>style.includes('.vandrouka-message-row') && style.includes('max-width: 720px') && style.includes('.vandrouka-message-text'));

// Exercise the actual compiled GET handler with mock authorization and pg queries.
function getHandler(authorized=true) {
  const calls=[]; let guardCount=0;
  const compiled = ts.transpileModule(route,{fileName:'route.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  class AdminHttpError extends Error { constructor(status,message) {super(message);this.status=status;} }
  const pool={ query: async (sql,params=[])=>{
    calls.push({sql,params});
    if(sql.includes('count(DISTINCT')) return {rows:[{total:3}]};
    if(sql.includes('count(*)::int AS total') && sql.includes('public.messages')) return {rows:[{total:61}]};
    if(sql.includes('SELECT t.id::text AS id')) return {rows:[{id:'trip-1',title:'Осень',count:61,last_message_at:'2026-10-09T12:00:00Z'}]};
    if(sql.includes('SELECT m.id::text')) return {rows:[{id:'msg-1',trip_id:'trip-1',author:'Test',author_email:'test@example.com',text:'Здравствуй',type:'user',is_deleted:true,created_at:'2026-10-09T12:00:00Z',edited_at:null}]};
    return {rows:[]};
  }};
  const modules={
    '@/admin/rolePolicy':{RESOURCE_ROLE_POLICY:{messages:['admin'],members:['admin'],friends:['admin']}},
    '@/admin/server':{ AdminHttpError, adminErrorResponse:(e)=>Response.json({error:e.message},{status:e.status||500}), adminPool:()=>pool,
      requireAdmin:async (_headers,roles)=>{guardCount++;if(!authorized)throw new AdminHttpError(403,'Недостаточно прав');if(!roles)throw new Error('Missing roles');return {role:'admin'};} },
  };
  const exports={};
  vm.runInNewContext(compiled,{exports,require:(key)=>{if(!(key in modules))throw Error('Unknown import '+key);return modules[key];},Response,URL,URLSearchParams,console},{filename:'grouped-route.js'});
  return {GET:exports.GET,calls,get guardCount(){return guardCount;}};
}
function request(query) { const url=new URL('https://example.com/api/admin/resources/grouped/messages'+query); return {headers:new Headers(),nextUrl:url}; }
const routeContext={params:Promise.resolve({resource:'messages'})};
await check('Runtime: paged parent trips query returns groups',async()=>{
  const h=getHandler(); const res=await h.GET(request('?page=2'),routeContext);const data=await res.json();
  return res.status===200 && data.total===3 && data.page===2 && data.limit===30 && data.rows[0].id==='trip-1' && h.guardCount===1 && h.calls[0].params.join(',')==='30,30' && res.headers.get('Cache-Control')==='no-store';
});
await check('Runtime: child query includes trip ID and page limits',async()=>{
  const h=getHandler();const res=await h.GET(request('?id=trip-1&page=2&q=hello'),routeContext);const data=await res.json();
  return res.status===200 && data.page===2 && data.limit===50 && data.total===61 && data.rows[0].is_deleted===true && h.calls[0].params.join(',')==='%hello%,trip-1,50,50' && h.calls[1].params.join(',')==='%hello%,trip-1';
});
await check('Runtime: parent search is parameterized',async()=>{
  const h=getHandler();await h.GET(request('?q=%25%22%3B%20DROP%20TABLE%20messages%3B'),routeContext);
  return h.calls.length===2 && h.calls.every(c=>c.params[0].includes('DROP TABLE')) && h.calls.every(c=>!c.sql.includes('DROP TABLE'));
});
await check('Runtime: invalid ID fails before SQL',async()=>{
  const h=getHandler();const res=await h.GET(request('?id='+'x'.repeat(201)),routeContext);
  return res.status===400 && h.calls.length===0;
});
await check('Runtime: non-moderator rejected before SQL',async()=>{
  const h=getHandler(false);const res=await h.GET(request(''),routeContext);
  return res.status===403 && h.calls.length===0 && h.guardCount===1;
});
console.log(`Wave 6B message grouping: ${passed}/${passed+failed} passed`);
if(failed)process.exitCode=1;
