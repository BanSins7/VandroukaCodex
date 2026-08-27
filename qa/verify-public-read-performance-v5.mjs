import fs from 'node:fs';

const checks = [];
function expect(label, condition) {
  checks.push([label, Boolean(condition)]);
}
function read(path) { return fs.readFileSync(path, 'utf8'); }

const cache = read('server/src/lib/asyncTtlCache.ts');
const locations = read('server/src/trips/routes/locations.ts');
const cms = read('server/src/routes/publicCms.ts');
const migration = read('server/migrations/054_public_read_performance.sql');
const env = read('server/.env.example');
const diag = read('qa/load/k6-public-api-diagnostic.js');

expect('bounded server-side TTL cache exists', cache.includes('MAX_ENTRIES = 512') && cache.includes('inFlight'));
expect('catalog uses server-side single-flight cache', locations.includes('CATALOG_PUBLIC_CACHE_TTL_MS') && locations.includes('catalog:query:${req.originalUrl}'));
expect('catalog ids path is cached', locations.includes('catalog:ids:${ids.join(",")}'));
expect('public CMS site-content is cached', cms.includes('public-cms:site-content:${locale}'));
expect('public CMS events are cached', cms.includes('public-cms:events'));
expect('catalog performance migration exists', migration.includes('idx_location_catalog_public_coords_id'));
expect('catalog city/sort indexes exist', migration.includes('idx_location_catalog_public_city') && migration.includes('idx_location_catalog_public_sort'));
expect('cache TTLs are configurable', env.includes('CATALOG_PUBLIC_CACHE_TTL_MS=30000') && env.includes('CMS_PUBLIC_CACHE_TTL_MS=10000'));
expect('endpoint diagnostic is included', diag.includes('latency_catalog') && diag.includes('latency_site_content') && diag.includes('latency_cms_events'));

const failed = checks.filter(([, ok]) => !ok);
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
console.log(`\nV5 public-read QA: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) process.exit(1);
