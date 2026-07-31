import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { logDir, seedManifestFile } from "../env/runtime.mjs";
import { sanitizeArtifactValue } from "../lib.mjs";

export default class QaSummaryReporter {
  constructor() { this.startedAt = new Date().toISOString(); this.results = []; }
  onTestEnd(test, result) {
    this.results.push({
      name: test.titlePath().join(" > "),
      status: result.status,
      durationMs: result.duration,
      reason: result.error?.message?.split("\n")[0],
    });
  }
  onEnd(result) {
    const runId = process.env.QA_RUN_ID;
    const directory = path.resolve("qa", "artifacts", `e2e-${runId}`);
    fs.mkdirSync(directory, { recursive: true });
    const counts = this.results.reduce((all, item) => ({ ...all, [item.status]: (all[item.status] || 0) + 1 }), {});
    const gitSha = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", windowsHide: true }).stdout?.trim() || "unavailable";
    const summary = {
      runId, suite: "e2e", status: result.status, gitSha,
      environment: { node: process.version, platform: `${process.platform}-${process.arch}` },
      startedAt: this.startedAt, finishedAt: new Date().toISOString(), counts, results: this.results,
      skippedReasons: this.results.filter((item) => item.status === "skipped").map((item) => ({ name: item.name, reason: item.reason || "test.skip" })),
    };
    fs.writeFileSync(path.join(directory, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    fs.writeFileSync(path.join(directory, "summary.md"), [
      "# e2e", "", `Run: \`${runId}\``, `Git: \`${gitSha}\``, `Result: ${JSON.stringify(counts)}`, "",
      ...this.results.map((item) => `- **${item.status.toUpperCase()}** ${item.name} (${item.durationMs} ms)${item.reason ? ` — ${item.reason}` : ""}`),
      "",
    ].join("\n"));
    if (fs.existsSync(seedManifestFile)) fs.copyFileSync(seedManifestFile, path.join(directory, "seed-manifest.json"));
    const evidenceLogs = path.join(directory, "logs");
    fs.mkdirSync(evidenceLogs, { recursive: true });
    for (const service of ["fake", "api", "client", "landing"]) {
      const source = path.join(logDir, `${service}.log`);
      if (!fs.existsSync(source)) continue;
      const log = sanitizeArtifactValue(fs.readFileSync(source, "utf8"));
      fs.writeFileSync(path.join(evidenceLogs, `${service}.log`), log.slice(-100_000), "utf8");
    }
  }
}
