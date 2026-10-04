import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const deploy = read("deploy.sh");
const route = read("server/src/routes/deploy.ts");
const workflow = read(".github/workflows/deploy.yml");
const bootstrap = read("scripts/bootstrap-autodeploy-vps.sh");
const publisher = read("scripts/publish-production.ps1");

const checks = [
  ["deploy uses isolated exact-SHA worktrees", deploy.includes('worktree add --detach') && deploy.includes('TARGET_SHA')],
  ["candidate builds before production stop", deploy.indexOf('Building candidate while') < deploy.indexOf('Stopping production only after')],
  ["database backup precedes migrations", deploy.indexOf('Creating pre-migration database backup') < deploy.indexOf('Applying server SQL migrations')],
  ["rollback restores database", deploy.includes('pg_restore') && deploy.includes('restore_database')],
  ["rollback restores prior PM2 snapshot", deploy.includes('PM2_DUMP_BACKUP') && deploy.includes('pm2 resurrect')],
  ["last known good SHA is persisted", deploy.includes('last-good-sha') && deploy.includes('write_state "success"')],
  ["broken candidate leaves current production untouched", deploy.includes('SWITCH_STARTED') && deploy.includes('Candidate rejected before production switch')],
  ["deploy runner is promoted only after candidate health checks", deploy.indexOf('wait_http "${PUBLIC_URL%/}/api/health"') < deploy.indexOf('deploy-runner.sh.new')],
  ["webhook validates exact repo and SHA", route.includes('DEPLOY_EXPECTED_REPO') && route.includes('^[0-9a-fA-F]{40}$')],
  ["webhook detached deploy survives server restart", route.includes('detached: true') && route.includes('child.unref()')],
  ["status is persisted outside process memory", route.includes('DEPLOY_STATE_PATH') && route.includes('readDeployState')],
  ["CI verifies before deploy", workflow.includes('needs: verify')],
  ["CI runs the production QA runner", workflow.includes('node qa/run-production-static.mjs')],
  ["VPS runs the same production QA runner", deploy.includes('node qa/run-production-static.mjs')],
  ["CI waits for exact SHA success", workflow.includes('active" = "$TARGET_SHA') && workflow.includes('state" = "success')],
  ["CI treats rollback as failed deployment", workflow.includes('state" = "rolled_back')],
  ["bootstrap configures stable runner", bootstrap.includes('DEPLOY_SCRIPT_PATH') && bootstrap.includes('deploy-runner.sh')],
  ["Windows publisher verifies before push", publisher.includes('qa/run-production-static.mjs') && publisher.includes('git push origin deploy')],
  ["Windows publisher excludes known scratch folders",
    publisher.includes("core.quotePath=false") &&
    (publisher.includes('StartsWith("photo-work/")') || publisher.includes("photo-work/*")) &&
    (publisher.includes("^vandrouka_.*_patch(?:/|$)") || publisher.includes("^vandrouka_.*_patch/"))
  ],
];

let failures = 0;
for (const [name, ok] of checks) {
  if (ok) console.log(`PASS ${name}`);
  else { failures += 1; console.error(`FAIL ${name}`); }
}
if (failures) {
  console.error(`Autodeploy QA failed: ${failures}/${checks.length}`);
  process.exit(1);
}
console.log(`Autodeploy QA passed: ${checks.length}/${checks.length}`);
