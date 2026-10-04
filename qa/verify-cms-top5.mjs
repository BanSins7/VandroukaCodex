import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const checks = [
  ['events can upload photo', () => read('client/src/payload/collections/LandingEvents.ts').includes('UploadableUrlField')],
  ['events expose photo verification', () => read('client/src/payload/collections/LandingEvents.ts').includes('photo_verified_at') && read('client/src/payload/collections/LandingEvents.ts').includes('Собственное фото BELTRIP')],
  ['CMS media upload endpoint exists', () => fs.existsSync(path.join(root, 'client/src/app/api/admin/content/media-upload/route.ts'))],
  ['uploaded CMS media can be served', () => fs.existsSync(path.join(root, 'client/src/app/uploads/cms/[filename]/route.ts'))],
  ['media/blog/settings use upload field', () => ['Media.ts','BlogPosts.ts','SiteSettings.ts'].every((name) => read(`client/src/payload/collections/${name}`).includes('UploadableUrlField'))],
  ['dynamic CMS page route exists', () => fs.existsSync(path.join(root, 'client/src/app/(app)/[slug]/page.tsx'))],
  ['page blocks validate page existence', () => read('client/src/payload/collections/PageBlocks.ts').includes('Сначала создайте страницу')],
  ['dead footer zones removed', () => !read('client/src/payload/collections/SiteLinks.ts').includes('footer-product') && !read('client/src/lib/cmsSiteContent.ts').includes('footer-product')],
  ['catalog editor exposes all locales', () => ['name_ru','name_be','name_en','name_zh','description_ru','description_be','description_en','description_zh'].every((key) => read('client/src/payload/components/ResourceBrowser.tsx').includes(key))],
  ['catalog editor exposes provenance', () => ['rating_source_url','duration_verified_at','working_hours_source_url','photo_verified_at','source_verified_at'].every((key) => read('client/src/payload/components/ResourceBrowser.tsx').includes(key))],
  ['bookings and notifications visible in admin', () => read('client/src/admin/resources.ts').includes('bookings:') && read('client/src/admin/resources.ts').includes('notifications:')],
];
let failed = 0;
for (const [name, fn] of checks) {
  let ok = false;
  try { ok = Boolean(fn()); } catch { ok = false; }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed += 1;
}
if (failed) {
  console.error(`CMS top-5 QA failed: ${failed}/${checks.length}`);
  process.exit(1);
}
console.log(`CMS top-5 QA passed: ${checks.length}/${checks.length}`);
