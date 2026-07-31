import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import "./env/load-runtime.mjs";
import { assertArtifactPath, assertQaServiceUrl } from "./env/safety.mjs";
import { logDir, seedManifestFile } from "./env/runtime.mjs";

const utcStamp = new Date().toISOString().replace(/[:.]/g, "-");
export const runId = process.env.QA_RUN_ID || `qa-release-${utcStamp}`;
export const baseUrl = assertQaServiceUrl(process.env.QA_BASE_URL || "http://127.0.0.1:3100", "QA_BASE_URL", ["http:"]);
export const apiUrl = assertQaServiceUrl(process.env.QA_API_URL || "http://127.0.0.1:4100", "QA_API_URL", ["http:"]);

function commandVersion(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true });
  return result.status === 0 ? String(result.stdout || result.stderr).trim().split(/\r?\n/)[0] : "unavailable";
}

export function sanitizeArtifactValue(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return String(text)
    .replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[redacted]@")
    .replace(/\bBearer\s+[A-Za-z0-9._~-]+/gi, "Bearer [redacted]")
    .replace(/\bsk-or-v1-[A-Za-z0-9_-]+\b/g, "[redacted-api-key]")
    .replace(/\b[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-jwt]")
    .replace(/[A-Z0-9._%+-]+@(?![A-Z0-9.-]+\.(?:test|invalid)\b)[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]");
}

function sanitizeDetails(value) {
  if (value === undefined) return undefined;
  if (typeof value === "string") return sanitizeArtifactValue(value);
  return JSON.parse(sanitizeArtifactValue(value));
}

export class QaReport {
  constructor(name) {
    this.name = name;
    this.startedAt = new Date().toISOString();
    this.results = [];
  }

  async check(name, fn, options = {}) {
    const started = performance.now();
    try {
      const details = await fn();
      this.results.push({ name, status: "passed", durationMs: Math.round(performance.now() - started), details: sanitizeDetails(details) });
    } catch (error) {
      const status = options.optional ? "skipped" : "failed";
      this.results.push({ name, status, durationMs: Math.round(performance.now() - started), reason: sanitizeArtifactValue(error?.stack || error) });
    }
  }

  async save() {
    const finishedAt = new Date().toISOString();
    const counts = this.results.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
    const gitSha = commandVersion("git", ["rev-parse", "HEAD"]);
    const environment = {
      node: process.version,
      npm: process.platform === "win32" ? commandVersion("cmd.exe", ["/d", "/s", "/c", "npm --version"]) : commandVersion("npm", ["--version"]),
      docker: commandVersion("docker", ["--version"]),
      platform: `${process.platform}-${process.arch}`,
    };
    const payload = {
      runId, suite: this.name, baseUrl, apiUrl, gitSha, environment,
      startedAt: this.startedAt, finishedAt, counts, results: this.results,
      skippedReasons: this.results.filter((item) => item.status === "skipped").map((item) => ({ name: item.name, reason: item.reason })),
    };
    const root = path.resolve("qa", "artifacts");
    const artifactStamp = runId.replace(/^qa-release-/, "");
    const dir = assertArtifactPath(root, path.join(root, `${this.name}-${artifactStamp}`));
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "summary.json"), `${JSON.stringify(payload, null, 2)}\n`);
    const lines = [
      `# ${this.name}`, "", `Run: \`${runId}\``, `Target: ${baseUrl}`, `API: ${apiUrl}`,
      `Git: \`${gitSha}\``, `Result: ${JSON.stringify(counts)}`, "",
    ];
    for (const item of this.results) lines.push(`- **${item.status.toUpperCase()}** ${item.name} (${item.durationMs} ms)${item.reason ? ` — ${item.reason.split("\n")[0]}` : ""}`);
    await fs.writeFile(path.join(dir, "summary.md"), `${lines.join("\n")}\n`);
    try { await fs.copyFile(seedManifestFile, path.join(dir, "seed-manifest.json")); } catch { /* fixtures may not exist for static-only use */ }
    await fs.mkdir(path.join(dir, "logs"), { recursive: true });
    for (const service of ["fake", "api", "client", "landing"]) {
      try {
        const log = sanitizeArtifactValue(await fs.readFile(path.join(logDir, `${service}.log`), "utf8"));
        await fs.writeFile(path.join(dir, "logs", `${service}.log`), log.slice(-100_000), "utf8");
      } catch { /* service may not have been started for this suite */ }
    }
    console.log(JSON.stringify(counts), dir);
    return { ...payload, artifactDir: dir };
  }
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertQaIdentity(email) {
  const value = String(email || "").toLowerCase();
  const [local, domain] = value.split("@");
  assert(local?.startsWith("qa-") && domain?.endsWith(".test"), `Unsafe QA identity: ${email}`);
}

export async function request(pathname, options = {}) {
  const headers = { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const response = await fetch(`${apiUrl}${pathname}`, { ...options, headers, redirect: options.redirect || "manual", signal: AbortSignal.timeout(options.timeout || 20_000) });
  const text = await response.text();
  let body = text;
  try { body = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { response, body, text };
}

export function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}
