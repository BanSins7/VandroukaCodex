import { existsSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rulesPath = path.join(root, ".codex", "rules", "vandrouka.rules");

const cases = [
  { name: "bare deploy", command: ["deploy.sh"], expected: "forbidden" },
  { name: "relative deploy", command: ["./deploy.sh"], expected: "forbidden" },
  { name: "shell deploy", command: ["bash", "./deploy.sh"], expected: "forbidden" },
  {
    name: "production ssh with options",
    command: ["ssh", "-p", "22", "root@87.232.65.200"],
    expected: "forbidden",
  },
  {
    name: "remote copy",
    command: ["scp", "build.tar", "root@87.232.65.200:/var/www/vandrouka"],
    expected: "forbidden",
  },
  {
    name: "force push",
    command: ["git", "push", "--force", "origin", "deploy"],
    expected: "forbidden",
  },
  { name: "ordinary push", command: ["git", "push", "origin", "codex/tz-02"], expected: "prompt" },
  { name: "direct sql", command: ["psql", "-d", "vandrouka_qa"], expected: "prompt" },
  { name: "server migration", command: ["npm", "run", "migrate"], expected: "prompt" },
  { name: "external email test", command: ["npm", "run", "test:email"], expected: "prompt" },
  { name: "git inspection", command: ["git", "status", "--short", "--branch"], expected: "allow" },
  { name: "type check", command: ["npm", "run", "type-check"], expected: "allow" },
  { name: "policy test", command: ["npm", "run", "qa:codex-policy"], expected: "allow" },
];

if (!existsSync(rulesPath)) {
  console.error(`[codex-policy] Missing rules file: ${rulesPath}`);
  process.exit(1);
}

function windowsDesktopCandidates() {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) return [];
  const binRoot = path.join(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin");
  if (!existsSync(binRoot)) return [];

  return readdirSync(binRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(binRoot, entry.name, "codex.exe"))
    .filter((candidate) => existsSync(candidate))
    .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
}

function resolveCodexCli() {
  const explicit = process.env.CODEX_CLI_PATH?.trim();
  const candidates = explicit ? [explicit] : ["codex", ...windowsDesktopCandidates()];
  let lastFailure = "Codex CLI was not found";

  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ["--version"], {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
    });
    if (!probe.error && probe.status === 0) return candidate;
    lastFailure = probe.error?.message || probe.stderr.trim() || `exit ${probe.status}`;
  }

  const hint = process.platform === "win32"
    ? "Set CODEX_CLI_PATH to an executable Codex CLI path and retry."
    : "Install Codex CLI or set CODEX_CLI_PATH and retry.";
  console.error(`[codex-policy] BLOCKED: ${lastFailure}. ${hint}`);
  process.exit(1);
}

const codexCli = resolveCodexCli();

function checkPolicy(testCase) {
  const result = spawnSync(
    codexCli,
    ["execpolicy", "check", "--pretty", "--rules", rulesPath, "--", ...testCase.command],
    {
      cwd: root,
      encoding: "utf8",
      windowsHide: true,
    }
  );

  if (result.error) {
    const hint = process.platform === "win32"
      ? "Set CODEX_CLI_PATH to an executable Codex CLI path and retry."
      : "Install Codex CLI or set CODEX_CLI_PATH and retry.";
    throw new Error(`${result.error.message}. ${hint}`);
  }

  if (result.status !== 0) {
    throw new Error(
      `execpolicy exited ${result.status}: ${(result.stderr || result.stdout).trim() || "no output"}`
    );
  }

  let payload;
  try {
    payload = JSON.parse(result.stdout);
  } catch {
    throw new Error(`execpolicy returned non-JSON output: ${result.stdout.trim() || "<empty>"}`);
  }

  const actual = payload.decision ?? payload.result?.decision;
  if (actual !== testCase.expected) {
    throw new Error(`expected ${testCase.expected}, received ${String(actual)}`);
  }
}

let failures = 0;
for (const testCase of cases) {
  try {
    checkPolicy(testCase);
    console.log(`[codex-policy] PASS ${testCase.name}: ${testCase.expected}`);
  } catch (error) {
    failures += 1;
    console.error(
      `[codex-policy] FAIL ${testCase.name}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

if (failures > 0) {
  console.error(`[codex-policy] ${failures}/${cases.length} checks failed`);
  process.exit(1);
}

console.log(`[codex-policy] ${cases.length}/${cases.length} checks passed`);
