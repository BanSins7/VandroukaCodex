#!/usr/bin/env node
/**
 * BELTRIP public-localization inventory — read-only. Node 18+, no dependencies.
 * Run from repo root: node qa/audit-public-localization.mjs [--out report-directory]
 * No database connection, translation service or production access.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const LANGS = ['ru', 'be', 'en', 'zh'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const now = new Date().toISOString();
const argv = process.argv.slice(2);
const outIndex = argv.indexOf('--out');
if (outIndex !== -1 && !argv[outIndex+1]) throw new Error('Missing --out directory');
const OUT = outIndex !== -1 ? path.resolve(process.cwd(), argv[outIndex+1]) : path.join(ROOT, 'localization-audit');
const STRICT = argv.includes('--strict');
const STRICT_EVENTS = argv.includes('--strict-events');
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));
const rel = (absolute) => path.relative(ROOT, absolute).replaceAll('\\', '/');
const exists = (relative) => fs.existsSync(path.join(ROOT, relative));

function flatten(value, prefix = '', output = {}) {
  if (value && typeof value === 'object') {
    for (const [k,v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, output);
  } else if (prefix) output[prefix] = value;
  return output;
}
function unique(array) { return [...new Set(array)]; }
function placeholders(value) {
  if (typeof value !== 'string') return [];
  return [...value.matchAll(/\{\{?\s*([\w.]+)\s*\}?\}/g)].map((m) => m[1]).sort();
}
function languageSignals(value, locale) {
  if (typeof value !== 'string') return [];
  const flags = [];
  if (!value.trim()) flags.push('empty');
  if (locale === 'en' && /[А-Яа-яЁёІіЎў]/u.test(value)) flags.push('cyrillic-in-en-review');
  if (locale === 'zh' && /[А-Яа-яЁёІіЎў]/u.test(value)) flags.push('cyrillic-in-zh-review');
  if (locale === 'be' && /[ИиЪъЩщ]/u.test(value)) flags.push('ru-only-letters-in-be-review');
  return flags;
}

const dictionary = Object.fromEntries(LANGS.map(l => [l, flatten(readJson(`client/src/i18n/locales/${l}/translation.json`))]));
const baseKeys = Object.keys(dictionary.ru);
const baseSet = new Set(baseKeys);
const issues = [];
const maxExamples = 30;
const counters = {};
const dictRows = [];
for (const lang of LANGS) {
  const dict = dictionary[lang];
  const keys = Object.keys(dict);
  const missing = baseKeys.filter(k => !Object.hasOwn(dict, k));
  const extras = keys.filter(k => !baseSet.has(k));
  const empties = keys.filter(k => typeof dict[k] !== 'string' || !dict[k].trim());
  const variables = baseKeys.filter(k => Object.hasOwn(dict, k) && JSON.stringify(placeholders(dict[k])) !== JSON.stringify(placeholders(dictionary.ru[k])));
  const copied = lang === 'ru' ? [] : baseKeys.filter(k => Object.hasOwn(dict,k) && typeof dict[k] === 'string' && dict[k] === dictionary.ru[k] && /[А-Яа-яЁёІіЎў]/u.test(dict[k]));
  const foreignScript = lang === 'ru' ? [] : keys.flatMap(k => languageSignals(dict[k], lang).filter(x => x !== 'empty').map(x => ({key:k,kind:x})));
  counters[lang] = {keys:keys.length, missing:missing.length, extra:extras.length, emptyOrNonstring:empties.length, placeholderMismatch:variables.length, identicalToRussianWithCyrillic:copied.length, scriptWarnings:foreignScript.length};
  for (const key of missing) issues.push({source:'dictionary',locale:lang,type:'missing-key',key});
  for (const key of extras) issues.push({source:'dictionary',locale:lang,type:'extra-key',key});
  for (const key of empties) issues.push({source:'dictionary',locale:lang,type:'blank-or-nonstring',key});
  for (const key of variables) issues.push({source:'dictionary',locale:lang,type:'placeholder-mismatch',key});
  for (const key of copied) issues.push({source:'dictionary',locale:lang,type:'same-as-ru-review',key});
  for (const item of foreignScript) issues.push({source:'dictionary',locale:lang,type:item.kind,key:item.key});
  dictRows.push({locale:lang, ...counters[lang], missingExamples:missing.slice(0,maxExamples), placeholderExamples:variables.slice(0,maxExamples)});
}

const publicContent = readJson('client/src/i18n/publicContent.json');
const sections = ['articles','events','places','blog','attractions'];
const contentStats = {};
for (const lang of LANGS) {
  contentStats[lang] = {};
  for (const sec of sections) {
    const localized = publicContent?.[lang]?.[sec] ?? {};
    const ru = publicContent?.ru?.[sec] ?? {};
    const baseIds = Object.keys(ru);
    const ids = Object.keys(localized);
    const missingIds = baseIds.filter(id => !Object.hasOwn(localized, id));
    const extraIds = ids.filter(id => !Object.hasOwn(ru, id));
    let fields = 0, missingFields = 0, blankFields = 0, sameRuCyrillic = 0;
    for (const id of baseIds) {
      const expected = flatten(ru[id]);
      const actual = flatten(localized[id] ?? {});
      for (const [key, original] of Object.entries(expected)) {
        if (typeof original !== 'string' || !original.trim()) continue;
        fields++;
        const got = actual[key];
        if (got === undefined) missingFields++;
        else if (typeof got !== 'string' || !got.trim()) blankFields++;
        else if (lang !== 'ru' && got === original && /[А-Яа-яЁёІіЎў]/u.test(original)) sameRuCyrillic++;
      }
    }
    contentStats[lang][sec] = {records:ids.length,missingIds:missingIds.length,extraIds:extraIds.length,sourceTextFields:fields,missingFields,blankFields,sameRuCyrillic};
    if (missingIds.length) issues.push(...missingIds.map(key => ({source:`publicContent.${sec}`,locale:lang,type:'missing-content-id',key})));
    if (missingFields || blankFields) issues.push({source:`publicContent.${sec}`,locale:lang,type:'missing-or-blank-fields-count',count:missingFields+blankFields});
  }
}
const eventsJson = readJson('client/src/landing/data/allEvents179.json');
const latestEvents = Array.isArray(eventsJson) ? eventsJson : (eventsJson.events ?? []);
const latestIds = unique(latestEvents.map(item => String(item?.id ?? '')).filter(Boolean));
const currentEventKeys = Object.keys(publicContent.ru.events ?? {});
const overlap = latestIds.filter(id => Object.hasOwn(publicContent.ru.events, id));
const untranslatedEventIds = latestIds.filter(id => !Object.hasOwn(publicContent.ru.events, id));
const currentEventStats = {sourceRecords:latestEvents.length,uniqueSourceIds:latestIds.length,oldLocalizationIds:currentEventKeys.length,matchedById:overlap.length,sourceIdsWithoutLocalization:untranslatedEventIds.length};

const sourceRoots = [
  'client/src/app/(app)',
  'client/src/app/(landing)',
  'client/src/components',
  'client/src/landing',
  'client/src/onboarding',
  'client/src/screens',
  'client/src/hooks',
  'client/src/lib',
  'client/src/data',
  'client/src/constants',
  'server/src',
  'server/landing/src',
];
const excludedPath = /(?:^|\/)(?:admin|payload|node_modules|__tests__|tests?|migrations|scripts|seeds|fixtures|generated|i18n)(?:\/|$)|\.(?:test|spec|d)\.|(?:\.json$)|(?:\.css$)|(?:\.scss$)/i;
const codeExtensions = new Set(['.tsx','.ts','.jsx','.js']);
const visibleHints = /\b(?:label|placeholder|title|alt|aria-label|description|tooltip|message|helperText|error|toast|caption|emptyState|subtitle)\s*[:=]|>\s*[А-Яа-яЁёІіЎў][^<\n]{1,160}</u;
const literalHints = /(?:["'`][^"'`\n]{1,130}[А-Яа-яЁёІіЎў][^"'`\n]{0,130}["'`])/u;
const cyrillic = /[А-Яа-яЁёІіЎў]/u;
const obviousComment = /^\s*(?:\/\/|\*|\/\*|\*\/)/;
const fileMatches = [];
function sourceBucket(file) {
  if (/^client\/src\/(?:constants\/attractions|landing\/data|data\/)/.test(file)) return 'editorial-static-data';
  if (/^server\/src\/(?:catalog|rag|news|seeds)\//.test(file)) return 'server-content-and-rag';
  if (/^server\//.test(file)) return 'server-public-and-errors';
  if (/\.(?:tsx|jsx)$/.test(file)) return 'user-interface';
  return 'runtime-utilities';
}
let filesConsidered = 0, linesConsidered = 0, cyrillicLines = 0;
function crawl(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    const f = path.join(dir, entry.name);
    const r = rel(f);
    if (excludedPath.test(r)) continue;
    if (entry.isDirectory()) {crawl(f); continue;}
    if (!entry.isFile() || !codeExtensions.has(path.extname(entry.name))) continue;
    filesConsidered++;
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    linesConsidered += lines.length;
    lines.forEach((line, i) => {
      if (!cyrillic.test(line) || obviousComment.test(line)) return;
      cyrillicLines++;
      const direct = visibleHints.test(line);
      const literal = literalHints.test(line);
      if (!direct && !literal) return;
      const confidence = direct ? 'likely-user-facing' : 'manual-review';
      fileMatches.push({file:r,line:i+1,bucket:sourceBucket(r),confidence,snippet:line.trim().slice(0,220)});
    });
  }
}
for (const root of sourceRoots) crawl(path.join(ROOT,root));
fileMatches.sort((a,b) => a.file.localeCompare(b.file) || a.line-b.line);
const candidateFileCount = unique(fileMatches.map(row => row.file)).length;
const likelyCount = fileMatches.filter(row => row.confidence === 'likely-user-facing').length;
const sourceBuckets = Object.fromEntries(unique(fileMatches.map(x => x.bucket)).map(bucket => [bucket,{lines:fileMatches.filter(x=>x.bucket===bucket).length,files:unique(fileMatches.filter(x=>x.bucket===bucket).map(x=>x.file)).length}]));

const routeFiles = [];
function walkRoutes(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir,{withFileTypes:true})) {
    const f=path.join(dir,ent.name);
    if (ent.isDirectory()) walkRoutes(f);
    else if (/^page\.(tsx|jsx|ts|js)$/.test(ent.name)) {
      const r=rel(f);if (!r.includes('/admin/') && !r.includes('/(payload)/')) routeFiles.push(r);
    }
  }
}
walkRoutes(path.join(ROOT, 'client/src/app'));
routeFiles.sort();

const cmsContracts = [
  {area:'Site texts', file:'client/src/app/api/cms/site-content/route.ts', capability:'value_ru/be/en/zh; runtime fallback to Russian'},
  {area:'CMS page documents', file:'client/src/payload/collections/Pages.ts', capability:'separate locale documents; production publication coverage unknown'},
  {area:'CMS events', file:'client/src/payload/collections/LandingEvents.ts', capability:'single title/description/location, no localized fields in collection'},
  {area:'CMS blog posts', file:'client/src/payload/collections/BlogPosts.ts', capability:'single title/excerpt/content, no localized fields in collection'},
  {area:'Catalog response', file:'client/src/app/api/admin/content/catalog/route.ts', capability:'inspect locale_fallbacks and client mapping; production data unknown'},
  {area:'Static historic events', file:'client/src/landing/data/allEvents179.json', capability:'179 canonical IDs differ from 96 localized legacy IDs'},
  {area:'Landing/static articles and places', file:'client/src/i18n/publicContent.json', capability:'localized snapshots exist; published CMS overlays require separate verification'},
  {area:'Public API events', file:'client/src/app/api/cms/events/route.ts', capability:'API returns one Russian/raw content record with no requested locale'},
].map(item => ({...item, found:exists(item.file)}));

const report = {
  schemaVersion:1,
  generatedAt:now,
  scope:'Source snapshot only. No production database, browser tests, or live CMS content inspected.',
  languages:LANGS,
  dictionaries:{stats:dictRows,totalReferenceKeys:baseKeys.length,comparisonTo:'ru'},
  publicContent:contentStats,
  calendar:currentEventStats,
  staticSourceReview:{scannedFiles:filesConsidered,scannedLines:linesConsidered,cyrillicNoncommentLines:cyrillicLines,candidateLines:fileMatches.length,likelyVisibleLines:likelyCount,filesWithCandidates:candidateFileCount, buckets:sourceBuckets,notes:'Heuristic candidates include possible false positives; comments, non-public code and admin UI are excluded, but not every dynamic/API text can be statically classified.'},
  publicRouteFiles:routeFiles,
  contracts:cmsContracts,
  unresolvedProductionChecks:['Published CMS pages and field locales','Actual PostgreSQL catalog IDs and locale_fallbacks','Production CMS events/blog and any new content','Runtime API error text and notifications','E-mails, PDF/CSV exports, AI response language','Browser visual checks in four locales'],
  candidateLines:fileMatches,
  dictionaryIssues:issues,
  currentEventSourceIdsMissingTranslations:untranslatedEventIds,
};
function csv(rows, keys) {
  const cell = v => `"${String(v ?? '').replaceAll('"','""')}"`;
  return [keys.map(cell).join(','),...rows.map(row=>keys.map(k=>cell(row[k])).join(','))].join('\r\n')+'\r\n';
}
fs.mkdirSync(OUT,{recursive:true});
fs.writeFileSync(path.join(OUT,'localization-audit.json'),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(path.join(OUT,'public-russian-candidates.csv'),csv(fileMatches,['file','line','bucket','confidence','snippet']));
fs.writeFileSync(path.join(OUT,'dictionary-issues.csv'),csv(issues,['source','locale','type','key','count']));
fs.writeFileSync(path.join(OUT,'events-without-localization.csv'),csv(untranslatedEventIds.map(id=>({id})),['id']));
const brief = [
 '# BELTRIP — аудит публичной локализации (блок 1)',
 '',
 `Дата запуска: ${now}. Источник: локальный снимок кода. **Не проверены** рабочая PostgreSQL и опубликованное содержимое CMS.`,
 '',
 '## Словари интерфейса',
 '',
 '| Язык | Ключей | Нет ключей | Пустые | Плейсхолдеры | Совпадают с RU (кириллица) |',
 '|---|---:|---:|---:|---:|---:|',
 ...dictRows.map(r=>`| ${r.locale} | ${r.keys} | ${r.missing} | ${r.emptyOrNonstring} | ${r.placeholderMismatch} | ${r.identicalToRussianWithCyrillic} |`),
 '',
 '## Старые и актуальные карточки',
 '',
 `* Календарь: ${currentEventStats.sourceRecords} исходных событий, ${currentEventStats.oldLocalizationIds} старых локализованных ID, совпало **${currentEventStats.matchedById}**, требуют сопоставления/перевода **${currentEventStats.sourceIdsWithoutLocalization}**.`,
 `* Static publicContent: ${sections.map(sec=>`${sec} — ${contentStats.ru[sec].records}`).join('; ')}. Это количество **статических** записей, не объём production CMS.`,
 '',
 '## Потенциально непереведённые строки кода',
 '',
 `Просканировано ${filesConsidered} файлов и ${linesConsidered} строк. Кандидатов: ${fileMatches.length} (${likelyCount} по признакам JSX/атрибутов) в ${candidateFileCount} файлах. Много кандидатов — из массивов достопримечательностей, а не интерфейса.`,
 ...Object.entries(sourceBuckets).map(([bucket,c])=>`* ${bucket}: ${c.lines} строк / ${c.files} файлов.`),
 'Это **подсказки для ручной проверки**, а не доказанные ошибки интерфейса.',
 '',
 '## Что уже поддерживается',
 '',
 '* 4 локали ru/be/en/zh и словари i18next; базовый fallback — русский.',
 '* Статические переводы publicContent; локализованные поля site-texts, site-links, media alt и отдельные записи CMS pages.',
 '',
 '## Что нужно сделать в следующих блоках',
 '',
 '1. Закрыть реальные пользовательские строки по CSV, а не переводить техническую CMS.',
 '2. Перевести актуальные 179 событий по стабильным ID и обновить связку без ложных дат/данных.',
 '3. Сопоставить записи production-каталога, переводы 420 статических мест и динамические CMS-карточки.',
 '4. Для новых CMS событий/блога внедрить локализованные поля или связанную таблицу переводов.',
 '5. Проверить пользовательские ошибки API, почту, уведомления, PDF, AI, SEO и мобильный интерфейс.',
 '6. Запустить проверки на локальном/стейджинг окружении с доступом к БД; затем визуальную приёмку.',
 '',
 '## Выходные файлы',
 '',
 '* `localization-audit.json` — полный машиночитаемый реестр.',
 '* `public-russian-candidates.csv` — кандидаты русских строк в пользовательском коде.',
 '* `dictionary-issues.csv` — проблемы словарей.',
 '* `events-without-localization.csv` — актуальные event ID без соответствующего статического перевода.',
 '',
 'Запуск: `node qa/audit-public-localization.mjs --out localization-audit` из корня репозитория.',
 'Сканер не меняет исходники, не вызывает AI, не подключается к БД и не посылает данные наружу.',
 ];
fs.writeFileSync(path.join(OUT,'README_RU.md'),brief.join('\n'));
console.log('[localization] dictionaries:',dictRows.map(x=>`${x.locale}=${x.keys}`).join(', '));
console.log(`[localization] events: ${currentEventStats.sourceRecords} canonical, ${currentEventStats.oldLocalizationIds} legacy translated, ${currentEventStats.matchedById} id matches`);
console.log(`[localization] source candidates: ${fileMatches.length} lines in ${candidateFileCount} files (${likelyCount} likely visible)`);
console.log(`[localization] reports: ${OUT}`);

const strictDictionaryFailures = issues.filter(x => ['missing-key','extra-key','blank-or-nonstring','placeholder-mismatch'].includes(x.type));
const strictContentFailures = Object.values(contentStats).flatMap(x=>Object.values(x)).filter(x=>x.missingIds || x.missingFields || x.blankFields);
if (STRICT && (strictDictionaryFailures.length || strictContentFailures.length)) {
  console.error(`[localization] STRICT failed: dictionary=${strictDictionaryFailures.length}, content sections=${strictContentFailures.length}`);
  process.exitCode = 1;
}
if (STRICT_EVENTS && untranslatedEventIds.length) {
  console.error(`[localization] STRICT EVENTS failed: ${untranslatedEventIds.length} unmatched current event IDs`);
  process.exitCode = 1;
}
