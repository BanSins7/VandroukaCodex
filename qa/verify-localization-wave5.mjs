import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root,relative),'utf8');
const content = JSON.parse(read('client/src/i18n/publicContent.json'));
const localeNames = ['ru','be','en','zh'];
const failures = [];
let checks = 0;
function check(name, fn) {
  try { fn(); console.log('PASS',name); checks++; }
  catch (e) { failures.push(name + ': ' + e.message); console.error('FAIL', name, e.message); }
}
for (const locale of localeNames) {
  check(`Static editorial articles complete: ${locale}`, () => {
    const posts = content[locale].articles;
    assert.equal(Object.keys(posts).length,7);
    for (const [id,post] of Object.entries(posts)) {
      assert.ok(post.title?.trim(),`${id} title`);
      assert.ok(post.tag?.trim(),`${id} tag`);
      assert.ok(Array.isArray(post.content) && post.content.length>4,`${id} content`);
      for (const [i,block] of post.content.entries()) {
        if (block.type === 'paragraph' || block.type === 'header') assert.ok(block.text?.trim(),`${id} block ${i}`);
        if (block.type === 'list') assert.ok(block.items?.every(v=>typeof v==='string' && v.trim()),`${id} list ${i}`);
      }
    }
  });
  check(`Static blog text complete: ${locale}`, () => {
    assert.equal(Object.keys(content[locale].blog).length,8);
    assert.ok(content[locale].blogSharedContent.length>250);
    for(const [id,post] of Object.entries(content[locale].blog)) {
      assert.ok(post.title?.trim() && post.excerpt?.trim(),`${id} title/excerpt`);
    }
  });
}
check('Pages API never falls back to Russian',()=>{
  const source=read('client/src/app/api/cms/pages/[slug]/route.ts');
  assert.doesNotMatch(source,/findContent\(["']ru["']\)/);
});
check('Dynamic CMS page never falls back to Russian',()=>{
  const source=read('client/src/app/(app)/[slug]/page.tsx');
  assert.doesNotMatch(source,/findForLocale\(["']ru["']\)/);
});
check('SEO only accepts locale-matching CMS site texts',()=>{
  const s=read('client/src/lib/seo.ts');
  assert.match(s,/locale === "ru" \? textValue\(row.value_ru\) : ""/);
});
check('Site text overrides respect requested language',()=>{
  const s=read('client/src/app/api/cms/site-content/route.ts');
  assert.match(s,/locale === "ru" \? stringValue\(row\[fallbackField\]\) : ""/);
});
check('Blog API reads locale and hides untranslated records',()=>{
  const s=read('client/src/app/api/blog/posts/route.ts');
  assert.match(s,/publishedBlogText\(/);
  assert.match(s,/req.nextUrl.searchParams.get\("locale"\)/);
  assert.match(s,/\.filter\(Boolean\)/);
});
check('Blog editor stores source locale and translations',()=>{
  const source=read('client/src/payload/collections/BlogPosts.ts');
  const migration=read('client/src/payload/migrations/20261011_080000_blog_localization.ts');
  assert.match(source,/name: "source_locale"/);
  assert.match(source,/name: "translations"/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS "translations" jsonb/);
  assert.match(read('client/src/payload/migrations/index.ts'),/20261011_080000_blog_localization/);
});
check('Blog and journal send selected locale',()=>{
  for(const f of ['client/src/landing/lib/cmsContent.ts','client/src/components/Blog.tsx']) {
    assert.match(read(f),/\/api\/blog\/posts\?locale=\$\{locale\}/);
  }
});
check('Calendar Wave 4 remains complete',()=>{
 const data=JSON.parse(read('client/src/i18n/calendarEvents179.json'));
 assert.equal(Object.keys(data.events).length,179);
 for(const item of Object.values(data.events)){
  for(const lang of ['be','en','zh']){
   assert.ok(item.translations[lang].title && item.translations[lang].description);
  }
 }
});
console.log(`\nLocalization wave 5 checks: ${checks} passed, ${failures.length} failed.`);
if(failures.length)process.exit(1);
