/** Regression: route optimization must NEVER suggest deleting an invented POI. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const req = createRequire(resolve(root, 'client/package.json'));
const ts = req('typescript');
const read = (name) => readFileSync(resolve(root, name), 'utf8');
const check = (name, fn) => { fn(); console.log(`PASS ${name}`); };
const libPath = resolve(root, 'client/src/lib/alesyaRouteOptimization.ts');
const transpiled = ts.transpileModule(read('client/src/lib/alesyaRouteOptimization.ts'), {
  fileName: libPath, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true,
});
assert.equal(transpiled.diagnostics?.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
const moduleInstance = new Module(libPath);
moduleInstance.filename = libPath;
moduleInstance.paths = Module._nodeModulePaths(root);
moduleInstance._compile(transpiled.outputText, libPath);
const { isRouteReductionRequest, verifiedTripStops, parseVerifiedReduction, renderVerifiedRouteReduction } = moduleInstance.exports;

const stops = verifiedTripStops([
  { id:'route-stop-1', name:'Парк Дружбы', day:1, time:'10:00:00' },
  { id:'route-stop-2', name:'Музей Гродно', day:1, time:'14:00:00' },
]);
check('Trip inventory is normalized and stays ID-based', () => {
  assert.equal(stops.length, 2);
  assert.equal(stops[1].name, 'Музей Гродно');
  assert.equal(stops[0].time, '10:00');
});
check('Optimization requests in RU, EN are routed to verified planner', () => {
  assert.equal(isRouteReductionRequest('Оптимизируй мою поездку, что лучше убрать?'), true);
  assert.equal(isRouteReductionRequest('Упрости маршрут на завтра'), true);
  assert.equal(isRouteReductionRequest('What stops should I remove from my trip?'), true);
  assert.equal(isRouteReductionRequest('Расскажи о музеях Гродно'), false);
});
check('Invented place in the same city with fabricated ID is rejected', () => {
  const bogus = JSON.stringify({ candidates:[{ stopId:'gro-hall-invented', reason:'busy_day' }] });
  assert.equal(parseVerifiedReduction(bogus, stops), null);
  const output = renderVerifiedRouteReduction('ru', stops, parseVerifiedReduction(bogus, stops));
  assert.equal(output.includes('Ратуша Гродно'), false);
});
check('Invented place name does not leak even if fake title accompanies a valid stop ID', () => {
  const spoof = JSON.stringify({ candidates:[{
    stopId:'route-stop-2', title:'Ратуша Гродно', name:'Ратуша Гродно', reason:'busy_day',
  }] });
  const candidates = parseVerifiedReduction(spoof, stops);
  assert.equal(candidates?.length, 1);
  const output = renderVerifiedRouteReduction('ru', stops, candidates);
  assert.match(output, /Музей Гродно/);
  assert.doesNotMatch(output, /Ратуша Гродно/);
});
check('Bad reason, duplicate IDs and invalid JSON all fail closed', () => {
  assert.equal(parseVerifiedReduction('not JSON', stops), null);
  assert.equal(parseVerifiedReduction('{"candidates":[{"stopId":"route-stop-2","reason":"fiction"}]}', stops), null);
  assert.equal(parseVerifiedReduction('{"candidates":[{"stopId":"route-stop-2","reason":"busy_day"},{"stopId":"route-stop-2","reason":"busy_day"}]}', stops), null);
});
check('Verified recommendations use persisted names and never mutate trip', () => {
  const candidates = parseVerifiedReduction('{"candidates":[{"stopId":"route-stop-1","reason":"time_check"}]}', stops);
  const output = renderVerifiedRouteReduction('ru', stops, candidates);
  assert.match(output, /Парк Дружбы/);
  assert.match(output, /Ни одна точка не удалена/);
});
check('Empty inventory and malformed proposals return safe abstention', () => {
  assert.match(renderVerifiedRouteReduction('ru', [], null), /не удалось подтвердить/);
  assert.match(renderVerifiedRouteReduction('en', stops, []), /can't confidently/);
});
check('Server snapshot fetches ordered route_stops directly from PostgreSQL', () => {
  const src = read('server/src/rag/tripContext.ts');
  assert.match(src, /SELECT id::text, name, day, time::text FROM route_stops/);
  assert.match(src, /routeStopsComplete: stopRows\.length <= 100/);
});
check('Strict assistant bypasses free-text output for optimization and verifies IDs', () => {
  const src = read('client/src/app/api/ai/group-chat/route.ts');
  const start = src.indexOf('if (isRouteReductionRequest(userMessage))');
  const rag = src.indexOf('appendRagToSystemPromptWithMeta(', start);
  assert.ok(start >= 0 && rag > start);
  assert.match(src.slice(start, rag), /parseVerifiedReduction/);
  assert.match(src.slice(start, rag), /renderVerifiedRouteReduction/);
  assert.match(src.slice(start, rag), /routeStopsComplete === true/);
  assert.match(src.slice(start, rag), /return (?:Response\.json|answerAndOptionallyPersist)/);
  assert.match(src.slice(start, rag), /answerAndOptionallyPersist/);
});
for (const file of [
 'client/src/app/api/ai/group-chat/route.ts',
 'client/src/lib/ragContext.ts',
 'client/src/lib/alesyaRouteOptimization.ts',
 'server/src/rag/tripContext.ts',
]) {
  const syntax = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  assert.equal(syntax.parseDiagnostics.length, 0, `${file}: invalid TS syntax`);
}
console.log('Alesya route grounding QA passed: 9/9 + 4 TS syntax checks');
