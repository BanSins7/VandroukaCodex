import fs from "node:fs";
const required = [
  "server/scripts/qa-provision-multiuser.mjs",
  "server/scripts/qa-refresh-load-tokens.mjs",
  "server/scripts/qa-cleanup-multiuser.mjs",
  "qa/load/k6-multiuser-write.js",
  "qa/load/k6-multiuser-ws.js",
];
let passed = 0;
for (const file of required) {
  const text = fs.readFileSync(file, "utf8");
  if (!text.trim()) throw new Error(`${file}: empty`);
  passed += 1;
}
const provision = fs.readFileSync(required[0], "utf8");
if (!provision.includes("QA_LOAD_CONFIRM")) throw new Error("provision safety guard missing");
passed += 1;
const cleanup = fs.readFileSync(required[2], "utf8");
if (!cleanup.includes("@loadtest.invalid") || !cleanup.includes("QA LOAD qa500-")) throw new Error("cleanup safety markers missing");
passed += 1;
const load = fs.readFileSync(required[3], "utf8");
if (load.includes("/ai") || load.includes("/billing") || load.includes("/oauth")) throw new Error("external/paid endpoint found");
passed += 1;
console.log(`V7 multi-user/write QA static verification: ${passed}/8 PASS`);
