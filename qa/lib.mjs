import fs from "node:fs/promises";
import path from "node:path";

export const runId = process.env.QA_RUN_ID || `qa-release-${new Date().toISOString().replace(/[:.]/g, "-")}`;
export const baseUrl = (process.env.QA_BASE_URL || "https://beltripplanner.com").replace(/\/$/, "");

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
      this.results.push({ name, status: "passed", durationMs: Math.round(performance.now() - started), details });
    } catch (error) {
      const status = options.optional ? "skipped" : "failed";
      this.results.push({ name, status, durationMs: Math.round(performance.now() - started), error: String(error?.stack || error) });
    }
  }

  async save() {
    const finishedAt = new Date().toISOString();
    const counts = this.results.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
    const payload = { runId, suite: this.name, baseUrl, startedAt: this.startedAt, finishedAt, counts, results: this.results };
    const dir = path.resolve("qa/artifacts", runId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${this.name}.json`), JSON.stringify(payload, null, 2));
    const lines = [`# ${this.name}`, "", `Run: \`${runId}\``, `Target: ${baseUrl}`, `Result: ${JSON.stringify(counts)}`, ""];
    for (const item of this.results) lines.push(`- **${item.status.toUpperCase()}** ${item.name} (${item.durationMs} ms)${item.error ? ` — ${item.error.split("\n")[0]}` : ""}`);
    await fs.writeFile(path.join(dir, `${this.name}.md`), `${lines.join("\n")}\n`);
    console.log(JSON.stringify(counts), dir);
    return payload;
  }
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function assertQaIdentity(email) {
  const local = String(email || "").split("@")[0];
  assert(/^qa-release-/.test(local) || /\+qa-release-/.test(local), `Unsafe QA identity: ${email}`);
}

export async function request(pathname, options = {}) {
  const headers = { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) };
  const response = await fetch(`${baseUrl}${pathname}`, { ...options, headers, redirect: options.redirect || "manual", signal: AbortSignal.timeout(options.timeout || 20_000) });
  const text = await response.text();
  let body = text;
  try { body = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { response, body, text };
}

export function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}
