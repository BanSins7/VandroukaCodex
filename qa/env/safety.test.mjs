import assert from "node:assert/strict";
import path from "node:path";
import { assertArtifactPath, assertQaDatabaseUrl, assertQaPort, assertQaServiceUrl, redactDatabaseUrl } from "./safety.mjs";

const safeDb = "postgresql://vandrouka_qa:local-only@127.0.0.1:55432/vandrouka_qa";
const parsed = assertQaDatabaseUrl(safeDb);
assert.equal(parsed.database, "vandrouka_qa");
assert.equal(parsed.user, "vandrouka_qa");
assert.match(redactDatabaseUrl(safeDb), /:\*\*\*@/);
assert.equal(assertQaPort("56432"), "56432");
assert.throws(() => assertQaPort("not-a-port"), /integer TCP port/);
assert.throws(() => assertQaPort("80"), /between 1024 and 65535/);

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

console.log("[qa-env-safety] 14/14 checks passed");
