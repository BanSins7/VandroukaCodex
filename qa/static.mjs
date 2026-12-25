import { spawnSync } from "node:child_process";
import { QaReport, assert } from "./lib.mjs";

const report = new QaReport("static");
const npmCommand = process.platform === "win32" ? "cmd" : "npm";
const npmArgs = (args) => process.platform === "win32" ? ["/c", "npm", ...args] : args;
const commands = [
  ["release gate", process.execPath, ["qa/run-production-static.mjs"], "."],
  ["client type-check", npmCommand, npmArgs(["run", "type-check"]), "client"],
  ["client lint", npmCommand, npmArgs(["run", "lint"]), "client"],
  ["client tests", npmCommand, npmArgs(["test"]), "client"],
  ["client production build", npmCommand, npmArgs(["run", "build"]), "client"],
  ["first-load budget", process.execPath, ["qa/bundle-budget.mjs"], "."],
  ["server type-check", npmCommand, npmArgs(["run", "type-check"]), "server"],
  ["server tests", npmCommand, npmArgs(["test"]), "server"],
  ["catalog canonical", npmCommand, npmArgs(["run", "catalog:validate"]), "server"],
  ["server production build", npmCommand, npmArgs(["run", "build"]), "server"],
];

for (const [name, command, args, cwd] of commands) {
  await report.check(name, () => {
    const result = spawnSync(command, args, { cwd, encoding: "utf8", stdio: "pipe" });
    assert(result.status === 0, `${name} failed\n${result.stdout ?? ""}\n${result.stderr ?? ""}\n${result.error?.message ?? ""}`);
    return result.stdout.slice(-4000);
  });
}

await report.check("tracked secret patterns", () => {
  const result = spawnSync("git", ["grep", "-nE", "(sk-or-v1-[A-Za-z0-9]{20,}|-----BEGIN (RSA |OPENSSH )?PRIVATE KEY-----|re_[A-Za-z0-9]{24,})", "--", ":!*.example"], { encoding: "utf8" });
  assert(result.status === 1, `Potential tracked secret:\n${result.stdout}`);
});

const output = await report.save();
if (output.results.some((item) => item.status === "failed")) process.exitCode = 1;
