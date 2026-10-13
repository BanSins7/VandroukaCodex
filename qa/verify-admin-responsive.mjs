import fs from "node:fs";
const read = (file) => fs.readFileSync(file, "utf8");
const css = read("client/src/payload/styles/admin.css");
const resource = read("client/src/payload/components/ResourceBrowser.tsx");
const messages = read("client/src/payload/components/AdminMessageGroups.tsx");
const audit = read("client/src/payload/components/AdminAuditGroups.tsx");
const upload = read("client/src/payload/components/UploadableUrlField.tsx");
const checks = [
 ["admin responsive CSS is scoped to Payload/CMS", css.includes("Responsive block 6 — BELTRIP administration and Payload CMS")],
 ["narrow admin pages use sensible padding and safe area", css.includes(".vandrouka-admin-page { padding: 16px 12px calc(20px + env(safe-area-inset-bottom, 0px)); }")],
 ["dashboard charts and metrics reflow", css.includes(".vandrouka-chart-grid, .vandrouka-distribution-grid { grid-template-columns: minmax(0,1fr); }")],
 ["mobile small-screen metrics stack", css.includes(".vandrouka-dashboard-metrics .vandrouka-stat-grid { grid-template-columns: minmax(0,1fr); }")],
 ["custom admin tables scroll locally", css.includes(".vandrouka-table-wrap,") && css.includes("overscroll-behavior-x: contain;")],
 ["operational table is keyboard accessible", resource.includes('role="region" aria-label={`Таблица: ${meta.title}`} tabIndex={0}')],
 ["catalog card grid retains single phone column", css.includes(".vandrouka-catalog-card-grid { grid-template-columns: 1fr")],
 ["catalog/editor mobile fields avoid iOS zoom", css.includes(".vandrouka-editor :is(input:not([type=\"checkbox\"]), select, textarea),") && css.includes("font-size: 16px; min-height: 44px; max-width: 100%;")],
 ["filter selects sized for touch", css.includes(".vandrouka-catalog-filter select,") && css.includes("min-height: 44px;")],
 ["catalog filter grid becomes one column", css.includes(".vandrouka-catalog-filter-grid,") && css.includes(".vandrouka-editor-grid { grid-template-columns: minmax(0,1fr); }")],
 ["image upload and preview wrap on phones", css.includes(".vandrouka-uploadable-url-actions { align-items: stretch; flex-direction: column; }")],
 ["media upload file chooser has accessible label", upload.includes('aria-label={`Выбрать файл: ${String(field?.label ?? "Файл")}`}')],
 ["media selected file is politely announced", upload.includes('aria-live="polite"')],
 ["editor uses accessible focus management", resource.includes("containerRef: editorDrawerRef")],
 ["editor has modal semantics and focus target", resource.includes('ref={editorDrawerRef} role="dialog" aria-modal="true"') && resource.includes('tabIndex={-1} className="vandrouka-drawer vandrouka-editor"')],
 ["editor backdrop closes only on direct click", resource.includes("if (event.target === event.currentTarget) closeEditor()")],
 ["details drawer locks focus and handles Escape", resource.includes("function DetailsPanel") && resource.includes("containerRef: drawerRef") && resource.includes('role="dialog" aria-modal="true"')],
 ["JSON message drawer supports keyboard Escape", messages.includes("containerRef: jsonDrawerRef") && messages.includes('ref={jsonDrawerRef} tabIndex={-1}')],
 ["JSON audit drawer supports keyboard Escape", audit.includes("containerRef: jsonDrawerRef") && audit.includes('ref={jsonDrawerRef} tabIndex={-1}')],
 ["native Payload edit controls sized for touch", css.includes(".collection-edit .doc-controls__controls .btn,") && css.includes(".collection-edit .document-controls .btn")],
 ["native Payload collection tables remain locally scrollable", css.includes(".collection-list table { min-width: max-content; }")],
 ["admin login uses accessible form", read("client/src/payload/components/Login.tsx").includes('aria-label="Вход администратора"')],
 ["dashboard period picker is explicitly labelled", read("client/src/payload/components/Dashboard.tsx").includes('aria-label={t("adminDashboard.period")}')],
 ["admin account controls retain touch size", css.includes(".vandrouka-account-actions button,") && css.includes(".vandrouka-account-form input,")],
 ["admin toast dismiss control is touch-sized", css.includes(".vandrouka-admin-toast button,")],
 ["reduced motion applies to custom admin animations", css.includes("@media (prefers-reduced-motion: reduce)")],
 ["responsive admin changes don't disable permission enforcement", read("client/src/payload/components/AdminNavLinks.tsx").includes("roleAllowed(role, RESOURCE_ROLE_POLICY")],
];
let failed=0;
for(const [name,ok] of checks){console.log((ok?"PASS ":"FAIL ")+name);if(!ok)failed++;}
if(failed){console.error("Admin responsive contracts: "+failed+" failures");process.exit(1);}
console.log("Admin responsive contracts: "+checks.length+" passed");
