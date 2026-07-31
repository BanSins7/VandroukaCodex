import path from "node:path";
import { createRequire } from "node:module";

import "./env/load-runtime.mjs";
import { repoRoot } from "./env/runtime.mjs";
import { assertQaDatabaseUrl } from "./env/safety.mjs";

assertQaDatabaseUrl(process.env.DATABASE_URL);
const requireFromServer = createRequire(path.join(repoRoot, "server", "package.json"));
const { Pool } = requireFromServer("pg");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();

const rows = [
  ["qa-poi-mir-culture", "Мирский замок", "culture", "Мир", 53.4515, 26.4731, 0, "published"],
  ["qa-poi-naliboki-nature", "Налибокская пуща", "nature", "Ивенец", 53.91, 26.47, 0, "published"],
  ["qa-poi-brest-entertainment", "QA Brest entertainment", "entertainment", "Брест", 52.0839, 23.6566, 12, "published"],
  ["qa-poi-minsk-food", "QA Belarusian cafe", "food", "Минск", 53.9006, 27.559, 25, "published"],
  ["qa-poi-unknown-price", "QA Unknown price museum", "culture", "Минск", 53.91, 27.57, null, "published"],
  ["qa-poi-draft-hidden", "QA Draft hidden", "culture", "Минск", 53.92, 27.58, 0, "draft"],
  ["qa-poi-foreign-rejected", "QA Foreign attraction", "culture", "Москва", 55.7558, 37.6173, 0, "rejected"],
];

try {
  await client.query("BEGIN");
  for (const [id, name, category, city, lat, lng, entryFee, contentStatus] of rows) {
    await client.query(
      `INSERT INTO location_catalog(
         id,name_key,name,description_key,description,category,rating,price,duration,image,
         lat,lng,city,region,entry_fee,is_active,content_status,source_reference,
         geocoding_source,name_ru,name_en,name_be,name_zh,description_ru,description_en,
         description_be,description_zh,locale_fallbacks,duration_minutes,duration_source,
         duration_verified_at,entry_fee_source_reference,entry_fee_verified_at,last_verified_at,rag_status
       ) VALUES(
         $1,$2,$3,$4,'Deterministic QA Belarus POI',$5,4.5,'','2 hours',$6,
         $7,$8,$9,'QA Region',$10,true,$11,$12,'qa-recorded',$3,$3,$3,$3,
         'Deterministic QA Belarus POI','Deterministic QA Belarus POI','Deterministic QA Belarus POI',
         'Deterministic QA Belarus POI',ARRAY['be','zh'],120,'qa-editorial',now(),$13,
         CASE WHEN $10::numeric IS NULL THEN NULL ELSE now() END,now(),'pending'
       ) ON CONFLICT(id) DO UPDATE SET
         name=EXCLUDED.name,category=EXCLUDED.category,lat=EXCLUDED.lat,lng=EXCLUDED.lng,
         city=EXCLUDED.city,entry_fee=EXCLUDED.entry_fee,is_active=true,
         content_status=EXCLUDED.content_status,source_reference=EXCLUDED.source_reference,
         entry_fee_source_reference=EXCLUDED.entry_fee_source_reference,last_verified_at=now()`,
      [
        id, `qa.${id}.name`, name, `qa.${id}.description`, category,
        `https://example.test/${id}.jpg`, lat, lng, city, entryFee, contentStatus,
        `qa-fixture:${id}`, entryFee == null ? null : `qa-fixture:${id}:entry-fee`,
      ],
    );
  }
  await client.query(
    `INSERT INTO location_catalog_photos(
       catalog_id,webp,width,height,byte_size,content_hash,source_url,updated_at,
       attribution,license_code,license_url,source_page_url,verified_at,is_approved
     ) VALUES(
       'qa-poi-mir-culture',decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==','base64'),
       1,1,46,'qa-approved-photo','https://example.test/mir.webp',now(),
       'QA Photographer','cc-by-4.0','https://creativecommons.org/licenses/by/4.0/',
       'https://example.test/mir-source',now(),true
     ) ON CONFLICT(catalog_id) DO UPDATE SET
       attribution=EXCLUDED.attribution,license_code=EXCLUDED.license_code,
       license_url=EXCLUDED.license_url,source_page_url=EXCLUDED.source_page_url,
       verified_at=EXCLUDED.verified_at,is_approved=true`,
  );
  await client.query(
    `INSERT INTO location_catalog_photos(
       catalog_id,webp,width,height,byte_size,content_hash,source_url,updated_at,is_approved
     ) VALUES(
       'qa-poi-naliboki-nature',decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==','base64'),
       1,1,46,'qa-unlicensed-photo','https://example.test/naliboki.webp',now(),true
     ) ON CONFLICT(catalog_id) DO UPDATE SET
       attribution=NULL,license_code=NULL,license_url=NULL,source_page_url=NULL,
       verified_at=NULL,is_approved=true`,
  );
  await client.query("COMMIT");
  console.log("Catalog QA fixtures applied");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
