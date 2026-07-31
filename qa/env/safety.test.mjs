import assert from "node:assert/strict";
import path from "node:path";
import { assertArtifactPath, assertQaDatabaseUrl, assertQaServiceUrl, redactDatabaseUrl } from "./safety.mjs";

const safeDb = "postgresql://vandrouka_qa:local-only@127.0.0.1:55432/vandrouka_qa";
const parsed = assertQaDatabaseUrl(safeDb);
assert.equal(parsed.database, "vandrouka_qa");
assert.equal(parsed.user, "vandrouka_qa");
assert.match(redactDatabaseUrl(safeDb), /:\*\*\*@/);

for (const unsafe of [
  "postgresql://vandrouka_qa:x@203.0.113.10:5432/vandrouka_qa",
  "postgresql://vandrouka_qa:x@db.example.com:5432/vandrouka_qa",
  "postgresql://vandrouka:x@127.0.0.1:55432/vandrouka_qa",
  "postgresql://vandrouka_qa:x@127.0.0.1:55432/vandrouka",
  "postgresql://vandrouka_qa:x@127.0.0.1:55432/beltripplanner_production",
]) {
  assert.throws(() => assertQaDatabaseUrl(unsafe), /QA|production|local|qa segment/i, unsafe);
}

assert.equal(assertQaServiceUrl("http://127.0.0.1:4100", "QA_API_URL"), "http://127.0.0.1:4100");
assert.throws(() => assertQaServiceUrl("https://beltripplanner.com", "QA_BASE_URL"), /QA_BASE_URL/);
assert.throws(() => assertQaServiceUrl("https://example.com", "QA_BASE_URL"), /QA_BASE_URL/);

const artifactsRoot = path.resolve("qa", "artifacts");
assert.equal(assertArtifactPath(artifactsRoot, path.join(artifactsRoot, "suite-run")), path.join(artifactsRoot, "suite-run"));
assert.throws(() => assertArtifactPath(artifactsRoot, path.resolve("server")), /escapes/);

console.log("[qa-env-safety] 11/11 checks passed");
