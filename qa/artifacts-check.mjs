import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { repoRoot } from "./env/runtime.mjs";
import { assertArtifactPath } from "./env/safety.mjs";

const artifactsRoot = path.join(repoRoot, "qa", "artifacts");
assertArtifactPath(artifactsRoot, artifactsRoot);
const failures = [];
let checked = 0;

const secretPatterns = [
  ["private key", /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/],
  ["OpenRouter key", /\bsk-or-v1-[A-Za-z0-9_-]{16,}\b/],
  ["bearer token", /\bBearer\s+(?!\[redacted\])[A-Za-z0-9._~-]{16,}/i],
  ["JWT", /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/],
  ["database credential", /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@/i],
  ["sensitive JSON field", /"(?:password|refreshToken|accessToken|cookie|authorization|totp_secret)"\s*:\s*"(?!\[redacted\]|<redacted>|null)[^"]+"/i],
  ["non-fixture email", /[A-Z0-9._%+-]+@(?![A-Z0-9.-]+\.(?:test|invalid)\b)[A-Z0-9.-]+\.[A-Z]{2,}/i],
];

function scanText(label, text) {
  for (const [finding, pattern] of secretPatterns) if (pattern.test(text)) failures.push(`${label}: ${finding}`);
}

function scanZip(candidate) {
  const listing = spawnSync("tar", ["-tf", candidate], { encoding: "utf8", windowsHide: true, maxBuffer: 10_000_000 });
  if (listing.status !== 0) {
    failures.push(`${path.relative(repoRoot, candidate)}: archive could not be inspected`);
    return;
  }
  for (const entry of listing.stdout.split(/\r?\n/).filter(Boolean)) {
    if (path.isAbsolute(entry) || entry.split(/[\\/]/).includes("..")) {
      failures.push(`${path.relative(repoRoot, candidate)}: unsafe archive entry`);
      continue;
    }
    if (/\.(?:png|jpe?g|webp|webm|woff2?|ttf)$/i.test(entry)) continue;
    const content = spawnSync("tar", ["-xOf", candidate, entry], { encoding: "utf8", windowsHide: true, maxBuffer: 20_000_000 });
    if (content.status === 0) scanText(`${path.relative(repoRoot, candidate)}!${entry}`, content.stdout);
  }
}

async function walk(directory) {
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const candidate = assertArtifactPath(artifactsRoot, path.join(directory, entry.name));
    if (entry.isDirectory()) await walk(candidate);
    else {
      checked += 1;
      if (/\.zip$/i.test(entry.name)) {
        scanZip(candidate);
        continue;
      }
      if (/\.har$/i.test(entry.name)) {
        const text = await fs.readFile(candidate, "utf8");
        scanText(path.relative(repoRoot, candidate), text);
        continue;
      }
      const buffer = await fs.readFile(candidate);
      if (buffer.includes(0)) {
        if (!/\.(?:png|jpe?g|webp|webm)$/i.test(entry.name) && process.env.QA_ARTIFACT_ALLOW_BINARY !== "1") failures.push(`${path.relative(repoRoot, candidate)}: binary artifact is not allowlisted`);
        continue;
      }
      const text = buffer.toString("utf8");
      scanText(path.relative(repoRoot, candidate), text);
    }
  }
}

await walk(artifactsRoot);
if (failures.length) {
  console.error(`[qa-artifacts] rejected ${failures.length} unsafe artifact finding(s):`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else console.log(`[qa-artifacts] ${checked} file(s) passed secret and privacy checks`);
