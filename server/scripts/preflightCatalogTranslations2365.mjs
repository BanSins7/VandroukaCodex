// Read-only production source preview. Runs BEFORE PM2 stop / database backup.
// If migration 095 was already applied, there is no need to compare an old snapshot.
import fs from "node:fs";
import crypto from "node:crypto";
import pg from "pg";
const sql = fs.readFileSync("migrations/095_catalog_translations_001_2365.sql", "utf8");
const match = sql.match(/\$BELTRIP2365PAYLOAD\$([\s\S]*?)\$BELTRIP2365PAYLOAD\$/);
if (!match) throw new Error("Catalog translation SQL payload not found");
const raw = match[1];
const digest = crypto.createHash("sha256").update(raw).digest("hex");
if (digest !== "ddd9def69e18d8d889511884f6c0dfd18c02ab940cad67a437c51e436f5179d1") throw new Error("Catalog translation payload checksum mismatch");
const rows = JSON.parse(raw);
if (rows.length !== 2365) throw new Error(`Wrong translation count: ${rows.length}`);
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing for read-only preflight");
const client = new pg.Client({connectionString:process.env.DATABASE_URL});
await client.connect();
try {
 const {rows: applied} = await client.query(
   `SELECT EXISTS(SELECT 1 FROM public.schema_migrations WHERE id = $1) AS applied`,
   ["095_catalog_translations_001_2365"]
 );
 if (applied[0]?.applied) {
    console.log("PASS: catalog 2365 migration already applied; preflight skipped");
 } else {
    const failures = [];
    let matched = 0;
    for (let offset=0; offset<rows.length; offset+=150) {
      const batch=rows.slice(offset,offset+150);
      const res=await client.query(
       `SELECT id, is_active, content_status, name, name_ru, description, description_ru
          FROM public.location_catalog WHERE id = ANY($1::text[])`, [batch.map(x=>x.id)]);
      const db=new Map(res.rows.map(x=>[x.id,x]));
      for(const row of batch) {
        const live=db.get(row.id);
        if (!live || live.is_active!==true || live.content_status!=="published" ||
             live.name!==row.orig_name || live.name_ru!==row.orig_name_ru ||
             live.description!==row.orig_description || live.description_ru!==row.orig_description) {
          failures.push(row.id);
        } else matched++;
      }
    }
    if (failures.length) {
      console.error(`BLOCKED: exact source matched ${matched}/2365. First differing IDs: ${failures.slice(0,15).join(", ")}`);
      process.exitCode=2;
    } else console.log("PASS: production source guard 2365/2365; no writes performed");
 }
} finally {await client.end();}
