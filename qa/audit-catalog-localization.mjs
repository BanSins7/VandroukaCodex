#!/usr/bin/env node
/** Read-only catalog translation coverage report. Runs offline or against public API. */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const content = JSON.parse(fs.readFileSync(path.join(root, 'client/src/i18n/publicContent.json'), 'utf8'));
const languages = ['be', 'en', 'zh'];
const args = process.argv.slice(2);
const arg = name => { const pos = args.indexOf(name); return pos >= 0 ? args[pos + 1] : null; };
const outputDir = path.resolve(arg('--out') ?? 'localization-catalog-audit');
const apiBase = arg('--api');
const norm = text => String(text ?? '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const csv = value => `"${String(value ?? '').replace(/"/g,'""').replace(/[\r\n]+/g,' ')}"`;
const rows = [];
const baselineIds = Object.keys(content.ru.attractions);

function missingEntry(id, russianName, lang, field, reason) { rows.push({ id, russianName, lang, field, reason }); }

async function loadPublishedCatalog(base) {
  const url = new URL(base.replace(/\/$/, '') + '/locations/catalog');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) {
    throw new Error('API URL must use HTTPS (or local HTTP).');
  }
  const all = [];
  for (let page = 1; page <= 200; page += 1) {
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', '48');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let response;
    try { response = await fetch(url, { headers: { accept: 'application/json' }, signal: controller.signal }); }
    finally { clearTimeout(timeout); }
    if (!response.ok) throw new Error(`Public catalog API returned HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.items)) throw new Error('Unexpected catalog API response');
    all.push(...data.items);
    if (!data.items.length || page >= Math.max(1, Number(data.totalPages || page))) break;
    if (page === 200) throw new Error('More than 200 pages, refusing incomplete report');
  }
  if (!all.length) throw new Error('Public catalog returned zero records; coverage cannot be checked');
  return all;
}

function sourceMatches(place, source) {
  const ru = place.names?.ru || place.nameRu || place.name;
  return Boolean(source?.name && norm(ru) === norm(source.name));
}

function hasLocalizedField(place, source, translation, lang, field) {
  const ru = field === 'name' ? place.names?.ru || place.nameRu || place.name
    : field === 'description' ? place.descriptions?.ru || place.description : place[field];
  const raw = field === 'name' ? place.names?.[lang] || place[`name${lang[0].toUpperCase()}${lang.slice(1)}`]
    : field === 'description' ? place.descriptions?.[lang] : null;
  if (raw && norm(raw) !== norm(ru)) return true;
  if (!sourceMatches(place, source) || !translation?.[field]) return false;
  return field === 'name' || (source?.[field] && norm(source[field]) === norm(ru));
}

const published = apiBase ? await loadPublishedCatalog(apiBase) : null;
const records = published ?? baselineIds.map(id => ({ id, name: content.ru.attractions[id].name, description: content.ru.attractions[id].description, city: content.ru.attractions[id].city, region: content.ru.attractions[id].region, workingHours: content.ru.attractions[id].workingHours, bestSeason: content.ru.attractions[id].bestSeason }));
const canonical = new Set(baselineIds);
for (const place of records) {
  const source = content.ru.attractions[place.id];
  const changed = Boolean(source && !sourceMatches(place, source));
  for (const lang of languages) {
    const localized = content[lang].attractions[place.id];
    for (const field of ['name', 'description', 'city', 'region']) {
      if (field !== 'name' && field !== 'description' && !place[field]) continue;
      if (!hasLocalizedField(place, source, localized, lang, field)) {
        missingEntry(place.id, place.names?.ru || place.nameRu || place.name, lang, field,
          !canonical.has(place.id) ? 'new-record-no-localization' : changed ? 'russian-source-changed' : 'missing-localized-value');
      }
    }
  }
}
const result = {
  mode: published ? 'live-public-catalog' : 'offline-dictionary-only',
  generatedAt: new Date().toISOString(),
  baselineCanonicalCount: baselineIds.length,
  publishedRecordCount: published?.length ?? null,
  newPublishedRecords: published?.filter(place => !canonical.has(place.id)).length ?? null,
  missingFields: rows.length,
  missingByLocale: Object.fromEntries(languages.map(lang => [lang, rows.filter(row => row.lang === lang).length])),
  note: published ? 'Read-only sample of public API; never changes production DB.' : 'Offline dictionary completeness only; not evidence of production coverage.',
};
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
fs.writeFileSync(path.join(outputDir, 'missing-translations.csv'), [
  ['id', 'russian_name', 'locale', 'field', 'reason'].map(csv).join(','),
  ...rows.map(row => [row.id, row.russianName, row.lang, row.field, row.reason].map(csv).join(',')),
].join('\n') + '\n');
console.log(JSON.stringify(result, null, 2));
console.log(`Reports saved to ${outputDir}`);
