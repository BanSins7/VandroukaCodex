import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const exists = (file) => fs.existsSync(path.join(root, file));
const checks = [];
const check = (label, ok) => checks.push({ label, ok: Boolean(ok) });

const resources = read("client/src/admin/resources.ts");
const resourceRoute = read("client/src/app/api/admin/resources/[resource]/route.ts");
const overview = read("client/src/app/api/admin/overview/route.ts");
const browser = read("client/src/payload/components/ResourceBrowser.tsx");
const candidateRoute = read("client/src/app/api/admin/content/catalog/[id]/photo-candidates/[candidateId]/route.ts");
const rollbackRoute = read("client/src/app/api/admin/content/catalog/[id]/photo-rollback/route.ts");
const blog = read("client/src/payload/collections/BlogPosts.ts");
const settings = read("client/src/payload/collections/SiteSettings.ts");
const rolePolicy = read("client/src/admin/rolePolicy.ts");
const navLinks = read("client/src/payload/components/AdminNavLinks.tsx");
const contentAccess = read("client/src/payload/collections/contentAccess.ts");
const adminCss = read("client/src/payload/styles/admin.css");

check("Catalog list uses shared publishable-photo predicate", resources.includes('hasPublishableCatalogPhotoSql("l", "p")'));
check("Catalog photo filter uses shared publishable-photo predicate", resourceRoute.includes('hasPublishableCatalogPhotoSql("l", "fp")'));
check("Dashboard photo statistics use the same predicate", overview.includes('hasPublishableCatalogPhotoSql("l", "p")'));
check("All-time dashboard range is not approximated by 3650 days", !overview.includes("3650") && overview.includes('range === "all"'));
check("Catalog rows are hidden while a new filter request loads", browser.includes("setLoading(true)") && browser.includes("result && !loading"));
check("Photo candidate decisions write admin audit", candidateRoute.includes("catalog.photo-candidate.${body.action}") && candidateRoute.includes("writeAdminAuditEvent"));
check("Photo rollback writes admin audit", rollbackRoute.includes('"catalog.photo.rollback"') && rollbackRoute.includes("writeAdminAuditEvent"));
check("Blog create/update/delete are audited", blog.includes('"blog.create"') && blog.includes('"blog.update"') && blog.includes('"blog.delete"'));
check("Site settings create is blocked after singleton exists", settings.includes("existing.totalDocs === 0") && settings.includes('singleton_key: { equals: "main" }'));
check("Resource role policy is centralized", rolePolicy.includes("RESOURCE_ROLE_POLICY") && resources.includes("RESOURCE_ROLE_POLICY") && navLinks.includes("RESOURCE_ROLE_POLICY") && contentAccess.includes("ROLE_SETS"));
check("Legacy resourceRoles copy was removed from ResourceBrowser", !browser.includes("const resourceRoles"));
check("Failed sidebar experiment components were removed", !exists("client/src/payload/components/AdminNav.tsx") && !exists("client/src/payload/components/AdminQuickSidebar.tsx"));
check("Failed sidebar experiment CSS was removed", !adminCss.includes("beltrip-quick-sidebar") && !adminCss.includes("beltrip-admin-nav-active"));

const failed = checks.filter((item) => !item.ok);
for (const item of checks) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.label}`);
if (failed.length) {
  console.error(`\nAdmin reliability QA failed: ${failed.length}/${checks.length}`);
  process.exit(1);
}
console.log(`\nAdmin reliability QA passed: ${checks.length}/${checks.length}`);
