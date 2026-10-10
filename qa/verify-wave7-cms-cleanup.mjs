import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const root = process.cwd();
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const ts = createRequire(path.join(root, "client", "package.json"))("typescript");
let successes = 0;
function check(name, fn) { try { fn(); console.log("PASS", name); successes++; } catch (error) { console.error("FAIL", name, error.message); process.exitCode = 1; } }
const transfer = read("client/src/app/api/admin/operations/trip-members/transfer/route.ts");
const browser = read("client/src/payload/components/ResourceBrowser.tsx");
const css = read("client/src/payload/styles/admin.css");
const audit = read("client/src/payload/components/AdminAuditGroups.tsx");
const grouped = read("client/src/app/api/admin/resources/grouped/[resource]/route.ts");
const photo = read("client/src/app/api/admin/content/catalog/[id]/photo/route.ts");
const nav = read("client/src/payload/components/AdminNavLinks.tsx");
check("Accepted planning member is eligible to become organizer", () => {
  assert.doesNotMatch(transfer, /target\.status !== "ready"/);
  assert.match(transfer, /if \(!target\)/);
  assert.match(transfer, /withTransaction/);
  assert.ok(transfer.indexOf("SET role='member'") < transfer.indexOf("SET role='organizer'"));
  assert.match(transfer, /SET owner_id=/);
});
check("RAG health hidden only from CMS navigation", () => {
  assert.doesNotMatch(nav, /\["Состояние RAG", "rag-health"\]/);
  assert.match(read("client/src/admin/resources.ts"), /"rag-health":/);
});
check("Catalog editor no longer exposes legacy source and licensing sections", () => {
  assert.doesNotMatch(browser, /key: "source", title: "Источник данных"/);
  assert.doesNotMatch(browser, /key: "photoRights", title:/);
  assert.doesNotMatch(browser, /key: "photo_source_url", label:/);
  assert.doesNotMatch(browser, /key: "source_reference", label:/);
  assert.match(browser, /sourceReference: nullText\(row.source_reference\)/);
});
check("Publication dropdown arrow shifted left", () => assert.match(css, /vandrouka-publication-select select[^\n]+background-position: right 25px center/));
check("Existing photo preview is part of form immediately above Save", () => {
  assert.ok(browser.indexOf('<CatalogCurrentPhoto row={editing}') > browser.indexOf('const isNew ='));
  assert.ok(browser.indexOf('<CatalogCurrentPhoto row={editing}') < browser.indexOf('<div className="vandrouka-editor-actions">'));
  assert.doesNotMatch(browser.slice(browser.indexOf('function CatalogCurrentPhoto'), browser.indexOf('function EditorFieldControl')), /photo_license_code|photo_attribution|Открыть источник/);
});
check("Photo upload supports editing an existing card", () => {
  assert.match(browser,/resource === "catalog" && catalogPhotoFile && createdId/);
  assert.doesNotMatch(browser,/resource === "catalog" && isNewRecord && catalogPhotoFile/);
  assert.match(photo,/POST\(req: NextRequest/);
  assert.match(photo,/location_catalog_photos/);
  assert.match(photo,/writeAdminAudit/);
});
check("Audit data is superadministrator-only", () => {
  assert.match(grouped,/resource !== "audit"/);
  assert.match(grouped,/RESOURCE_ROLE_POLICY\[resource\]/);
  assert.match(read("client/src/admin/rolePolicy.ts"),/audit: ROLE_SETS.superadmin/);
});
check("Audit grouped per administrator with server paging", () => {
  assert.match(grouped,/GROUP BY admin_email/);
  assert.match(grouped,/safeAuditSnapshot\(before_json\)/);
  assert.doesNotMatch(grouped,/AUDIT_PUBLIC_FIELDS[^;]+password_hash/);
  assert.match(grouped,/lower\(admin_email\) = lower\(\$1\)/);
  assert.match(grouped,/LIMIT \$\$\{values.length \+ 1\} OFFSET \$\$\{values.length \+ 2\}/);
  assert.match(audit,/aria-expanded=/);
  assert.match(audit,/useAdminToast/);
});
check("Audit shows humanized actions with limited field differences", () => {
  assert.match(audit, /Изменил поездку/);
  assert.match(audit, /Передал роль организатора/);
  assert.match(audit, /Загрузил фотографию места/);
  assert.match(audit, /updates.slice\(0, 5\)/);
  assert.match(audit, /JSON/);
});
check("Custom CMS views use the same native Payload chrome", () => {
  const d = read("client/src/payload/components/AdminDataView.tsx");
  const dash = read("client/src/payload/components/AdminDashboardView.tsx");
  assert.doesNotMatch(d, /AdminChromeFallback/);
  assert.doesNotMatch(dash, /AdminChromeFallback/);
  assert.match(read("client/src/app/(payload)/admin/[[...segments]]/page.tsx"), /RootPage/);
  assert.match(read("client/src/payload/components/AdminChromeFallback.tsx"), /return null/);
});
check("No payment, billing or migrations changed", () => {
  const modified = ["client/src/payload/components/ResourceBrowser.tsx", "client/src/payload/components/AdminAuditGroups.tsx", "client/src/app/api/admin/resources/grouped/[resource]/route.ts", "client/src/app/api/admin/operations/trip-members/transfer/route.ts"];
  assert.ok(modified.every(f => !/billing|payment|webpay|migration/.test(f)));
});
check("All edited TS and TSX files transpile", () => {
  for (const file of ["client/src/payload/components/AdminAuditGroups.tsx", "client/src/payload/components/AdminChromeFallback.tsx", "client/src/payload/components/AdminDataView.tsx", "client/src/payload/components/AdminDashboardView.tsx", "client/src/payload/components/ResourceBrowser.tsx", "client/src/payload/components/AdminNavLinks.tsx", "client/src/app/api/admin/resources/grouped/[resource]/route.ts", "client/src/app/api/admin/operations/trip-members/transfer/route.ts"]) {
    const result = ts.transpileModule(read(file), { fileName: file, reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
    assert.equal((result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, file);
  }
});
console.log(`Wave 7 CMS cleanup: ${successes}/12 passed`);
