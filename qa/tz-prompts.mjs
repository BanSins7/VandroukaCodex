import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const promptDir = join(root, "docs", "tz-remediation-prompts");
const failures = [];

const file = (name) => readFileSync(join(promptDir, name), "utf8");
const requireMarkers = (name, markers) => {
  const text = file(name);
  for (const marker of markers) {
    if (!text.includes(marker)) failures.push(`${name}: missing ${JSON.stringify(marker)}`);
  }
  const fences = (text.match(/^```/gm) ?? []).length;
  if (fences % 2 !== 0) failures.push(`${name}: unbalanced fenced code blocks`);
};

const expected = [
  "00_README.md", "01_GLOBAL_EXECUTION_CONTRACT.md", "02_SKILLS_MCP_AND_CODEX_SETUP.md",
  "03_LOCAL_QA_ENVIRONMENT.md", "04_PUBLIC_GUEST_PLANNER.md", "05_CATALOG_CONTENT_AND_RIGHTS.md",
  "06_CMS_PUBLIC_PAGES.md", "07_SUPPLIER_FORMS_AND_EVENTS.md", "08_NOTIFICATIONS_AND_REMINDERS.md",
  "09_GROUPS_INVITES_AND_CURATOR.md", "10_ACTIVITY_SELECTION_ATTRIBUTION.md",
  "11_PARTICIPANT_TRANSPORT_AND_MAP.md", "12_INDIVIDUAL_BUDGET.md", "13_EXPORT_SHARE_QR.md",
  "14_PROFILE_TARIFF_NO_PAYMENT.md", "15_DASHBOARD_NAV_ACCESSIBILITY.md",
  "16_ADMIN_SECURITY_MONITORING.md", "17_BACKUP_RESTORE_DATA_INTEGRITY.md",
  "18_PERFORMANCE_500_USERS.md", "19_SECURITY_PRIVACY_ACCEPTANCE.md",
  "20_FINAL_INTEGRATION_E2E.md", "21_TRACEABILITY_MATRIX.md", "22_PUBLIC_LANDING_DISCOVERY.md",
  "23_GROUP_CHAT_AND_ALESYA_QUALITY.md", "24_ANALYTICS_CONTACT_SUPPORT.md",
];

for (const name of expected) {
  try {
    const size = statSync(join(promptDir, name)).size;
    if (name !== "21_TRACEABILITY_MATRIX.md" && size > 7_000) {
      failures.push(`${name}: ${size} bytes exceeds 7000-byte prompt budget`);
    }
  } catch {
    failures.push(`${name}: missing file`);
  }
}

const active = expected.filter((name) => /^(0[5-9]|1\d|20|22|23|24)_/.test(name));
for (const name of active) {
  const text = file(name);
  if (text.includes("Применяй `01_GLOBAL_EXECUTION_CONTRACT.md`")) {
    failures.push(`${name}: duplicates global execution contract`);
  }
  if (text.includes("## Acceptance")) failures.push(`${name}: duplicate Acceptance section`);
}

for (const name of expected) {
  if (file(name).includes("/Users/serafim/Projects/vandrouka")) {
    failures.push(`${name}: stale workspace path`);
  }
}

if (statSync(join(root, "AGENTS.md")).size > 32_768) {
  failures.push("AGENTS.md exceeds default 32 KiB discovery limit");
}

requireMarkers("03_LOCAL_QA_ENVIRONMENT.md", ["COMPLETED", "bc8ee5e", "production-like", "--destroy-data"]);
requireMarkers("01_GLOBAL_EXECUTION_CONTRACT.md", ["google/gemini-3.1-flash-lite", "append-only", "Server persistence", "production"]);
requireMarkers("04_PUBLIC_GUEST_PLANNER.md", ["COMPLETED", "15fbf4a", "1..8", "0..1_000_000 BYN", "максимум 5", "HMAC", "advisory lock"]);
requireMarkers("05_CATALOG_CONTENT_AND_RIGHTS.md", ["culture|food|nature|entertainment", "Беларус", "license", "published", "SSRF"]);
requireMarkers("06_CMS_PUBLIC_PAGES.md", ["Payload", "draft|published|archived", "15 000", "push: false"]);
requireMarkers("07_SUPPLIER_FORMS_AND_EVENTS.md", ["030_supplier_event_submissions.sql", "submitted", "idempotency", "MIME"]);
requireMarkers("08_NOTIFICATIONS_AND_REMINDERS.md", ["029_notifications.sql", "24 часа", "1 час", "dedupe", "In-app"]);
requireMarkers("09_GROUPS_INVITES_AND_CURATOR.md", ["031_group_roles_curator_invites.sql", "максимум 8", "organizer", "curator", "tripId", "row lock"]);
requireMarkers("10_ACTIVITY_SELECTION_ATTRIBUTION.md", ["032_activity_attribution.sql", "addedBy", "409", "delete-all/reinsert"]);
requireMarkers("11_PARTICIPANT_TRANSPORT_AND_MAP.md", ["033_participant_transport_routes.sql", "car|bus|train|flight|transit|walking", "Belarus", "domestic"]);
requireMarkers("12_INDIVIDUAL_BUDGET.md", ["0..1_000_000 BYN", "equal|exact|percentage|individual", "rounding", "Не создавай billing"]);
requireMarkers("13_EXPORT_SHARE_QR.md", ["034_public_share_tokens.sql", "hash", "read-only", "formula injection", "QR"]);
requireMarkers("14_PROFILE_TARIFF_NO_PAYMENT.md", ["Auth.js + Express", "manual", "localStorage", "Оплата пока недоступна"]);
requireMarkers("15_DASHBOARD_NAV_ACCESSIBILITY.md", ["320x568", "WCAG 2.1 AA", "personal Alesya", "booking"]);
requireMarkers("16_ADMIN_SECURITY_MONITORING.md", ["TOTP", "ADMIN_ALLOWED_IPS", "fail-closed", "Payload"]);
requireMarkers("17_BACKUP_RESTORE_DATA_INTEGRITY.md", ["30 daily", "source=target", "restore-drill", "Только QA"]);
requireMarkers("18_PERFORMANCE_500_USERS.md", ["500", "production", "p95", "data-corruption"]);
requireMarkers("19_SECURITY_PRIVACY_ACCEPTANCE.md", ["P0", "P1", "IDOR", "CSRF", "SSRF", "PostHog"]);
requireMarkers("20_FINAL_INTEGRATION_E2E.md", ["npm run qa:release", "zero P0/P1", "payment", "production"]);
requireMarkers("22_PUBLIC_LANDING_DISCOVERY.md", ["guest planner", "POI", "320px", "fake"]);
requireMarkers("23_GROUP_CHAT_AND_ALESYA_QUALITY.md", ["google/gemini-3.1-flash-lite", "mentions", "reconnect", "no mutation claim"]);
requireMarkers("24_ANALYTICS_CONTACT_SUPPORT.md", ["POSTHOG_PERSONAL_API_KEY", "ticket", "revenue/payment", "role"]);

for (const referenced of [
  join("docs", "ALESYA_GUARDRAILS.md"),
  join("docs", "testing.md"),
  join("docs", "integration-ledger.md"),
  join("docs", "production-deployment-runbook.md"),
]) {
  try {
    statSync(join(root, referenced));
  } catch {
    failures.push(`missing referenced contract: ${referenced}`);
  }
}

if (failures.length) {
  console.error(`TZ prompt contract failed (${failures.length})`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`TZ prompt contract passed: ${expected.length} files; AGENTS.md ${statSync(join(root, "AGENTS.md")).size} bytes`);
