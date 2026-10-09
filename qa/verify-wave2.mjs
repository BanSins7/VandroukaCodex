/** Offline regressions for Wave 2; excludes payment and any live DB mutations. */
import { spawnSync } from 'node:child_process';
const scripts = [
  'verify-wave2-cms-api-runtime.mjs',
  'verify-wave2-annual-calendar.mjs',
  'verify-cms-event-integrity.mjs',
  'verify-cms-alesya-publication.mjs',
  'verify-alesya-chat-history.mjs',
  'verify-alesya-annual-events.mjs',
  'verify-events-route-alesya.mjs',
  'verify-product-p0-p2-fixes.mjs',
  'verify-alesya-route-grounding.mjs',
  'verify-admin-cms-ux.mjs',
];
let failed=0;
for(const script of scripts){
  process.stdout.write(`\n== ${script} ==\n`);
  const run=spawnSync(process.execPath,[`qa/${script}`],{stdio:'inherit'});
  if(run.status!==0){failed++;console.error(`FAIL ${script} (${run.status??'signal'})`);}
}
console.log(`\nWave 2 regression suites: ${scripts.length-failed}/${scripts.length} passed`);
if(failed) process.exitCode=1;
