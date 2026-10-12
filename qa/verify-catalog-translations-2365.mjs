// Static, offline content QA; runs on GitHub Actions and VPS before SQL migration.
import fs from "node:fs";
import crypto from "node:crypto";
const file = "server/migrations/095_catalog_translations_001_2365.sql";
const sql = fs.readFileSync(file, "utf8");
const match = sql.match(/\$BELTRIP2365PAYLOAD\$([\s\S]*?)\$BELTRIP2365PAYLOAD\$/);
if (!match) throw new Error("Translation SQL payload missing");
const payload = match[1];
const sha = crypto.createHash("sha256").update(payload).digest("hex");
if (sha !== "ddd9def69e18d8d889511884f6c0dfd18c02ab940cad67a437c51e436f5179d1") throw new Error(`Translation payload SHA mismatch: ${sha}`);
const rows = JSON.parse(payload);
if (rows.length !== 2365) throw new Error(`Expected 2365 records, got ${rows.length}`);
const ids = new Set();
const fields = ["name_be","description_be","name_en","description_en","name_zh","description_zh"];
for (const [i, row] of rows.entries()) {
  if (!row.id || ids.has(row.id) || row.id.startsWith("event-2024-")) throw new Error(`Duplicate/bad ID: ${row.id}`);
  ids.add(row.id);
  if (row.queue_position !== i+1) throw new Error(`Invalid queue sequence: ${row.id}`);
  if (!/^[a-f0-9]{64}$/.test(row.source_hash_sha256)) throw new Error(`Source hash missing: ${row.id}`);
  for (const field of fields) {
    if (typeof row[field] !== "string" || !row[field].trim()) throw new Error(`Blank ${field}: ${row.id}`);
  }
}
if (!sql.includes("CREATE TEMP TABLE _beltrip_2365_matched") || !sql.includes("SOURCE GUARD failed")) throw new Error("Missing source preflight guards");
console.log(`PASS: ${rows.length} translations, ${rows.length*6} localized text values, SHA-256 ${sha.slice(0,16)}...`);
