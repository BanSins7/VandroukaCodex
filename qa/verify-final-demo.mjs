import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [];
const pass = (name, ok, detail='') => checks.push({ name, ok, detail });

const curatedPath = path.join(root, 'client/src/landing/data/curatedEvents2024.json');
const curated = JSON.parse(fs.readFileSync(curatedPath, 'utf8'));
pass('calendar contains exactly 55 curated events', curated.count === 55 && curated.events?.length === 55, `count=${curated.events?.length}`);

const ids = new Set();
let missingImages = 0;
for (const event of curated.events ?? []) {
  ids.add(event.id);
  const rel = String(event.image || '').replace(/^\//, '');
  if (!rel || !fs.existsSync(path.join(root, 'client/public', rel))) missingImages += 1;
}
pass('all curated events have local supplied photos', missingImages === 0, `missing=${missingImages}`);
pass('curated events have unique ids', ids.size === 55, `unique=${ids.size}`);

const eventsData = read('client/src/landing/data/eventsData.ts');
pass('public events source is curated set', eventsData.includes('curatedEvents2024.json') && eventsData.includes('curateCalendarEvents'));
const cmsContent = read('client/src/landing/lib/cmsContent.ts');
pass('CMS archive is filtered through curated calendar', cmsContent.includes('setEvents(curateCalendarEvents(payload.events))'));

const css = read('client/public/landing/landing.css');
pass('language text moved right', css.includes('padding-left:18px') && css.includes('padding-left:20px'));

const about = read('client/src/components/pages/AboutContent.tsx');
pass('About team section removed', !about.includes('aboutPage.teamTitle') && !about.includes('aboutPage.team.${index}'));

const route = read('client/src/components/trip-workspace/TripRouteView.tsx');
pass('shared trip start marker is no longer suppressed', !route.includes('trip?.creationState?.tripType === "friends"') && route.includes('const originStop = useMemo'));

const catalogLocations = read('client/src/lib/catalogLocations.ts');
pass('unknown visit duration falls back to 1-2 hours', catalogLocations.includes('1-2 часа') || catalogLocations.includes('1-2 hours'));

const article = read('client/src/landing/data/articles.ts');
pass('news/article preamble shortened', article.includes('За пределами Мира и Несвижа Беларусь скрывает немало неожиданных архитектурных и природных жемчужин.') && !article.includes('Если вы уже гуляли по брусчатке Мирского замка'));

for (const item of checks) {
  console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name}${item.detail ? ` (${item.detail})` : ''}`);
}
const failed = checks.filter((item) => !item.ok);
if (failed.length) {
  console.error(`Final demo QA failed: ${failed.length}/${checks.length}`);
  process.exit(1);
}
console.log(`Final demo QA passed: ${checks.length}/${checks.length}`);
