import { spawnSync } from "node:child_process";

const commands = [
  ["static", "npm", ["run", "qa:static"]],
  ["api", "npm", ["run", "qa:api"]],
  ["alesya", "npm", ["run", "qa:alesya"]],
  ["providers", "npm", ["run", "qa:providers"]],
  ["e2e", "npm", ["run", "qa:e2e"]],
];
let failed = false;
for (const [name, command, args] of commands) {
  console.log(`\n=== ${name} ===`);
  const result = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, QA_REQUIRE_AUTH: "1" } });
  if (result.status !== 0) failed = true;
}
if (failed) process.exitCode = 1;
