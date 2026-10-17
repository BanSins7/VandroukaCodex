import fs from "node:fs";
import { spawnSync } from "node:child_process";

const required = [
  "qa/verify-ui-cms-share-hotfix.mjs",
  "qa/verify-responsive-foundation.mjs",
  "qa/verify-public-responsive.mjs",
  "qa/verify-auth-onboarding-responsive.mjs",
  "qa/verify-dashboard-responsive.mjs",
  "qa/verify-trip-workspace-responsive.mjs",
  "qa/verify-mobile-iphone16-nine-fixes.mjs",
  "qa/verify-trip-mobile-calendar-personal-budget.mjs",
  "qa/verify-alesya-responsive.mjs",
  "qa/verify-admin-responsive.mjs",
  "qa/verify-admin-cms-ux.mjs",
  "qa/verify-autodeploy-rollback.mjs",
  "qa/verify-cms-next7.mjs",
  "qa/verify-catalog-translations-2365.mjs",
];

const optionalCurrentPatchChecks = [
  "qa/verify-cms-top5.mjs",
  "qa/verify-final-demo.mjs",
  "qa/verify-preferences-route-sync.mjs",
  "qa/verify-location-map-events-ui.mjs",
  "qa/verify-friends-events-cms.mjs",
  "qa/verify-localization-wave4.mjs",
  "qa/verify-localization-wave5.mjs",
  "qa/verify-localization-wave6.mjs",
  "qa/verify-localization-wave7.mjs",
  "qa/verify-localization-wave7b.mjs",
  "qa/verify-localization-wave6b7c.mjs",
];

for (const file of required) {
  if (!fs.existsSync(file)) {
    console.error(`Missing required production QA: ${file}`);
    process.exit(1);
  }
}

const files = [...required, ...optionalCurrentPatchChecks.filter((file) => fs.existsSync(file))];
for (const file of files) {
  console.log(`\n=== ${file} ===`);
  const result = spawnSync(process.execPath, [file], { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`Production QA failed: ${file}`);
    process.exit(result.status ?? 1);
  }
}
console.log(`\nProduction static QA passed: ${files.length} suite(s)`);
