import fs from "node:fs";

const enable = fs.readFileSync("server/scripts/qa-enable-paid-for-load-users.mjs", "utf8");
const cleanup = fs.readFileSync("server/scripts/qa-cleanup-multiuser.mjs", "utf8");
const provision = fs.readFileSync("server/scripts/qa-provision-multiuser.mjs", "utf8");
const load = fs.readFileSync("qa/load/k6-multiuser-write.js", "utf8");

let passed = 0;

if (!enable.includes("id::text = ANY($1::text[])")) throw new Error("enable script text-ID comparison missing");
passed += 1;

if (!cleanup.includes("id::text = ANY($1::text[])")) throw new Error("cleanup id text comparison missing");
passed += 1;

if (!cleanup.includes("user_id::text = ANY($1::text[])")) throw new Error("cleanup refresh-token text comparison missing");
passed += 1;

if (enable.includes("ANY($1::uuid[])")) throw new Error("enable script still contains uuid[] comparison");
passed += 1;

if (cleanup.includes("ANY($1::uuid[])")) throw new Error("cleanup still contains uuid[] comparison");
passed += 1;

if (!provision.includes("qa_paid_override")) throw new Error("paid fixture provisioner change missing");
passed += 1;

if (!load.includes("write_402")) throw new Error("write_402 diagnostic missing");
passed += 1;

console.log(`V7.2 ID type QA verification: ${passed}/7 PASS`);
