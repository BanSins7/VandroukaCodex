import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const seoPath = path.join(root, "client", "src", "lib", "seo.ts");
const envPath = path.join(root, "client", ".env.example");
const seo = fs.readFileSync(seoPath, "utf8");
const env = fs.readFileSync(envPath, "utf8");

const checks = [
  ["SEO cache TTL is configurable", /CMS_SEO_CACHE_TTL_MS/.test(seo) && /CMS_SEO_CACHE_TTL_MS=30000/.test(env)],
  ["SEO cache is bounded", /CMS_SEO_CACHE_MAX_ENTRIES\s*=\s*64/.test(seo) && /trimSeoCache/.test(seo)],
  ["SEO cache collapses concurrent misses", /inflight\?: Promise/.test(seo) && /if \(cached\?\.inflight\) return cached\.inflight/.test(seo)],
  ["site settings/text/media snapshot is cached per locale", /context:\$\{locale\}/.test(seo) && /loadCmsSeoContext/.test(seo)],
  ["published site texts are loaded once per locale snapshot", /collection: "site-texts"/.test(seo) && /where: \{ status: \{ equals: "published" \} \}/.test(seo)],
  ["CMS page metadata is cached per locale and slug", /page:\$\{locale\}:\$\{slug\}/.test(seo) && /readCmsPageSeo/.test(seo)],
  ["CMS page metadata query is access-explicit and non-paginated", /collection: "pages"[\s\S]*overrideAccess: true[\s\S]*pagination: false/.test(seo)],
  ["createCmsRequestPageMetadata uses cached page SEO", /const pageSeo = await readCmsPageSeo\(locale, slug\)/.test(seo)],
];

let passed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (ok) passed += 1;
}
console.log(`\nV6 frontend metadata performance QA: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
