import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { ensureRuntimeEnv, repoRoot, seedManifestFile } from "./env/runtime.mjs";
import { assertQaDatabaseUrl } from "./env/safety.mjs";

const runtime = ensureRuntimeEnv();
const databaseUrl = process.env.QA_DATABASE_URL || runtime.QA_DATABASE_URL;
assertQaDatabaseUrl(databaseUrl);
const requireFromServer = createRequire(path.join(repoRoot, "server", "package.json"));
const { Pool } = requireFromServer("pg");
const bcrypt = requireFromServer("bcryptjs");

const ids = {
  organizerA: "10000000-0000-4000-8000-000000000001",
  organizerB: "10000000-0000-4000-8000-000000000002",
  member: "10000000-0000-4000-8000-000000000003",
  outsider: "10000000-0000-4000-8000-000000000004",
  curator: "10000000-0000-4000-8000-000000000005",
  unverified: "10000000-0000-4000-8000-000000000006",
  locked: "10000000-0000-4000-8000-000000000007",
  personalTrip: "20000000-0000-4000-8000-000000000001",
  groupTrip: "20000000-0000-4000-8000-000000000002",
  multiDayTrip: "20000000-0000-4000-8000-000000000003",
  originStop: "30000000-0000-4000-8000-000000000001",
  mirStop: "30000000-0000-4000-8000-000000000002",
  brestStop: "30000000-0000-4000-8000-000000000003",
  routeLeg: "40000000-0000-4000-8000-000000000001",
  message: "50000000-0000-4000-8000-000000000001",
  calendar: "60000000-0000-4000-8000-000000000001",
  task: "70000000-0000-4000-8000-000000000001",
};

const users = [
  ["organizer-a", ids.organizerA, runtime.QA_ORGANIZER_EMAIL, runtime.QA_ORGANIZER_PASSWORD, "QA Organizer A", true, {}],
  ["organizer-b", ids.organizerB, runtime.QA_ORGANIZER_B_EMAIL, runtime.QA_ORGANIZER_B_PASSWORD, "QA Organizer B", true, {}],
  ["member", ids.member, runtime.QA_MEMBER_EMAIL, runtime.QA_MEMBER_PASSWORD, "QA Member", true, {}],
  ["outsider", ids.outsider, runtime.QA_OUTSIDER_EMAIL, runtime.QA_OUTSIDER_PASSWORD, "QA Outsider", true, {}],
  ["curator", ids.curator, runtime.QA_CURATOR_EMAIL, runtime.QA_CURATOR_PASSWORD, "QA Curator", true, { fixtureRole: "curator" }],
  ["unverified", ids.unverified, runtime.QA_UNVERIFIED_EMAIL, runtime.QA_UNVERIFIED_PASSWORD, "QA Unverified", false, {}],
  ["locked", ids.locked, runtime.QA_LOCKED_EMAIL, runtime.QA_LOCKED_PASSWORD, "QA Locked", true, { locked: true, lockedReason: "qa-fixture" }],
];
const pois = [
  ["qa-poi-mir-culture", "Мирский замок", "culture", "Мир", 53.4515, 26.4731, 0, "published"],
  ["qa-poi-naliboki-nature", "Налибокская пуща", "nature", "Ивенец", 53.9100, 26.4700, 0, "published"],
  ["qa-poi-brest-entertainment", "Брестская крепость", "entertainment", "Брест", 52.0839, 23.6566, 12, "published"],
  ["qa-poi-minsk-food", "QA Belarusian cafe", "food", "Минск", 53.9006, 27.5590, 25, "published"],
  ["qa-poi-vitebsk-culture", "QA Vitebsk museum", "culture", "Витебск", 55.1904, 30.2049, 0, "published"],
  ["qa-poi-gomel-nature", "QA Gomel park", "nature", "Гомель", 52.4345, 30.9754, 0, "published"],
  ["qa-poi-grodno-culture", "QA Grodno castle", "culture", "Гродно", 53.6772, 23.8230, 0, "published"],
  ["qa-poi-polotsk-culture", "QA Polotsk cathedral", "culture", "Полоцк", 55.4856, 28.7686, 0, "published"],
  ["qa-poi-braslav-nature", "QA Braslav lakes", "nature", "Браслав", 55.6413, 27.0415, 0, "published"],
  ["qa-poi-grodno-food", "QA Grodno tavern", "food", "Гродно", 53.6790, 23.8290, 18, "published"],
  ["qa-poi-unknown-price", "QA Unknown price museum", "culture", "Минск", 53.91, 27.57, null, "published"],
  ["qa-poi-draft-hidden", "QA Draft hidden", "culture", "Минск", 53.92, 27.58, 0, "draft"],
  ["qa-poi-foreign-rejected", "QA Foreign attraction", "culture", "Москва", 55.7558, 37.6173, 0, "rejected"],
];

// Cards and the guest planner offer only places with an approved photo.
const poisWithApprovedPhoto = [
  "qa-poi-mir-culture",
  "qa-poi-vitebsk-culture",
  "qa-poi-gomel-nature",
  "qa-poi-grodno-culture",
  "qa-poi-polotsk-culture",
  "qa-poi-braslav-nature",
  "qa-poi-brest-entertainment",
  "qa-poi-grodno-food",
];

const pool = new Pool({ connectionString: databaseUrl, max: 2 });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query(`CREATE TABLE IF NOT EXISTS qa_fixture_aliases (
    alias TEXT PRIMARY KEY,
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);

  for (const [alias, id, email, password, name, verified, security] of users) {
    const passwordHash = bcrypt.hashSync(password, 10);
    const profileComplete = verified;
    const notifications = alias === "organizer-a" ? {
      due: [
        { alias: "trip-reminder-24h", dueAt: "2026-08-09T09:00:00.000Z", offsetHours: 24 },
        { alias: "trip-reminder-1h", dueAt: "2026-08-10T08:00:00.000Z", offsetHours: 1 },
      ],
    } : {};
    await client.query(
      `INSERT INTO users (id, email, password_hash, name, is_verified, profile_complete, security_json, notifications_json, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,now(),now())
       ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email, password_hash=EXCLUDED.password_hash,
         name=EXCLUDED.name, is_verified=EXCLUDED.is_verified, security_json=EXCLUDED.security_json,
         profile_complete=EXCLUDED.profile_complete, notifications_json=EXCLUDED.notifications_json, updated_at=now()`,
      [id, email, passwordHash, name, verified, profileComplete, JSON.stringify(security), JSON.stringify(notifications)]
    );
    await client.query(
      `INSERT INTO qa_fixture_aliases(alias,record_type,record_id,metadata_json)
       VALUES($1,'user',$2,$3::jsonb) ON CONFLICT(alias) DO UPDATE SET record_id=EXCLUDED.record_id,
       metadata_json=EXCLUDED.metadata_json,updated_at=now()`,
      [alias, id, JSON.stringify({ verified, role: alias })]
    );
  }

  const trips = [
    ["personal-trip", ids.personalTrip, ids.organizerA, "QA Personal Trip", "solo", "2026-08-10", "2026-08-11"],
    ["group-trip", ids.groupTrip, ids.organizerA, "QA Group Trip", "group", "2026-08-10", "2026-08-13"],
    ["multi-day-trip", ids.multiDayTrip, ids.organizerB, "QA Multi-day Trip", "solo", "2026-09-01", "2026-09-07"],
  ];
  for (const [alias, id, ownerId, name, mode, start, end] of trips) {
    // Same shape as the snapshot the product saves for a trip.
    const routeJson = alias === "group-trip" ? {
      destination: "belarus",
      departure: { name: "Москва", country: "Россия", coordinates: [55.7558, 37.6173], kind: "departure" },
      points: [
        { id: ids.mirStop, name: "Мирский замок", coordinates: [53.4515, 26.4731], kind: "attraction" },
        { id: ids.brestStop, name: "Брестская крепость", coordinates: [52.0839, 23.6566], kind: "attraction" },
      ],
      source: "guest-planner",
    } : null;
    await client.query(
      `INSERT INTO trips (id,owner_id,name,description,start_date,end_date,total_budget,currency,workspace_mode,settings_json,route_json,creation_state_json,created_at,updated_at)
       VALUES($1,$2,$3,'Deterministic isolated QA fixture',$4,$5,1200,'BYN',$6,'{}'::jsonb,$7::jsonb,'{}'::jsonb,now(),now())
       ON CONFLICT(id) DO UPDATE SET owner_id=EXCLUDED.owner_id,name=EXCLUDED.name,start_date=EXCLUDED.start_date,
       end_date=EXCLUDED.end_date,total_budget=EXCLUDED.total_budget,currency=EXCLUDED.currency,
       workspace_mode=EXCLUDED.workspace_mode,route_json=EXCLUDED.route_json,updated_at=now()`,
      [id, ownerId, name, start, end, mode, JSON.stringify(routeJson)]
    );
    await client.query(
      `INSERT INTO qa_fixture_aliases(alias,record_type,record_id,metadata_json) VALUES($1,'trip',$2,$3::jsonb)
       ON CONFLICT(alias) DO UPDATE SET record_id=EXCLUDED.record_id,metadata_json=EXCLUDED.metadata_json,updated_at=now()`,
      [alias, id, JSON.stringify({ mode, start, end })]
    );
  }

  const memberships = [
    [ids.personalTrip, ids.organizerA, "organizer"],
    [ids.groupTrip, ids.organizerA, "organizer"],
    [ids.groupTrip, ids.member, "member"],
    [ids.multiDayTrip, ids.organizerB, "organizer"],
  ];
  for (const [tripId, userId, role] of memberships) {
    await client.query(
      `INSERT INTO trip_members(trip_id,user_id,role,joined_at,status) VALUES($1,$2,$3,now(),'active')
       ON CONFLICT(trip_id,user_id) DO UPDATE SET role=EXCLUDED.role,status='active'`,
      [tripId, userId, role]
    );
  }

  // Chat and polls belong to the paid plan. Organizer A and the member have it,
  // organizer B stays on the free plan.
  for (const userId of [ids.organizerA, ids.member]) {
    await client.query(
      `INSERT INTO billing_subscriptions(id,subject_kind,user_id,tier,status,current_period_start,current_period_end)
       VALUES('qa-subscription-' || $1::text,'user',$1,'PAID','active',now()-interval '1 day',now()+interval '30 days')
       ON CONFLICT(id) DO UPDATE SET status='active',current_period_start=EXCLUDED.current_period_start,
         current_period_end=EXCLUDED.current_period_end,updated_at=now()`,
      [userId]
    );
  }

  // Curators are assignment-only. Remove stale membership left by older QA
  // fixture versions so the persisted chat attribution exercises that role.
  await client.query(
    "DELETE FROM trip_members WHERE trip_id=$1 AND user_id=$2",
    [ids.groupTrip, ids.curator]
  );

  await client.query(
    `INSERT INTO trip_curator_assignments
       (id,trip_id,user_id,assigned_by,status,starts_at,ends_at,created_at,updated_at)
     VALUES('qa-curator-group-trip',$1,$2,'qa-fixtures','active',now(),NULL,now(),now())
     ON CONFLICT(id) DO UPDATE SET
       trip_id=EXCLUDED.trip_id,user_id=EXCLUDED.user_id,assigned_by=EXCLUDED.assigned_by,
       status='active',starts_at=now(),ends_at=NULL,revoked_at=NULL,updated_at=now()`,
    [ids.groupTrip, ids.curator]
  );

  for (const [id, name, category, city, lat, lng, entryFee, contentStatus] of pois) {
    await client.query(
      `INSERT INTO location_catalog(
         id,name_key,name,description_key,description,category,rating,price,duration,image,
         lat,lng,city,region,entry_fee,is_active,content_status,source_reference,
         geocoding_source,name_ru,name_en,name_be,name_zh,description_ru,description_en,
         description_be,description_zh,locale_fallbacks,duration_minutes,duration_source,
         duration_verified_at,entry_fee_source_reference,entry_fee_verified_at,last_verified_at,rag_status
       ) VALUES(
         $1,$2,$3,$4,'Deterministic QA Belarus POI',$5,4.5,'','2 hours',$6,
         $7,$8,$9,'QA Region',$10,true,$11,$12,
         'qa-recorded',$3,$3,$3,$3,'Deterministic QA Belarus POI','Deterministic QA Belarus POI',
         'Deterministic QA Belarus POI','Deterministic QA Belarus POI',ARRAY['be','zh'],120,'qa-editorial',
         now(),$13,CASE WHEN $10::numeric IS NULL THEN NULL ELSE now() END,now(),'pending'
       )
       ON CONFLICT(id) DO UPDATE SET
         name=EXCLUDED.name,category=EXCLUDED.category,lat=EXCLUDED.lat,lng=EXCLUDED.lng,
         city=EXCLUDED.city,entry_fee=EXCLUDED.entry_fee,is_active=true,
         content_status=EXCLUDED.content_status,source_reference=EXCLUDED.source_reference,
         entry_fee_source_reference=EXCLUDED.entry_fee_source_reference,last_verified_at=now()`,
      [
        id,
        `qa.${id}.name`,
        name,
        `qa.${id}.description`,
        category,
        `https://example.test/${id}.jpg`,
        lat,
        lng,
        city,
        entryFee,
        contentStatus,
        `qa-fixture:${id}`,
        entryFee == null ? null : `qa-fixture:${id}:entry-fee`,
      ]
    );
    await client.query(
      `INSERT INTO qa_fixture_aliases(alias,record_type,record_id,metadata_json) VALUES($1,'poi',$1,$2::jsonb)
       ON CONFLICT(alias) DO UPDATE SET metadata_json=EXCLUDED.metadata_json,updated_at=now()`,
      [
        id,
        JSON.stringify({
          category,
          country: id === "qa-poi-foreign-rejected" ? "Russia" : "Belarus",
          entryFee,
        }),
      ]
    );
  }

  // This non-canonical row is deliberately inserted once. Re-running the canonical
  // seed must preserve it, which gives the isolated QA gate a deterministic
  // production-like preservation sentinel.
  await client.query(
    `INSERT INTO location_catalog(
       id,name_key,name,description_key,description,category,price,duration,image,
       lat,lng,city,region,is_active,content_status,source_reference,geocoding_source,
       name_ru,name_en,name_be,name_zh,description_ru,description_en,description_be,
       description_zh,locale_fallbacks,last_verified_at,rag_status
     ) VALUES(
       'qa-poi-existing-preserved','qa.preserved.name','QA Existing preserved place',
       'qa.preserved.description','Must survive canonical seed reruns','culture','','','',
       53.89,27.54,'Минск','QA Region',true,'published','qa-fixture:preservation-sentinel',
       'qa-recorded','QA Existing preserved place','QA Existing preserved place',
       'QA Existing preserved place','QA Existing preserved place','Must survive canonical seed reruns',
       'Must survive canonical seed reruns','Must survive canonical seed reruns',
       'Must survive canonical seed reruns',ARRAY['be','zh'],now(),'pending'
     ) ON CONFLICT(id) DO NOTHING`,
  );

  for (const id of poisWithApprovedPhoto) {
    await client.query(
      `INSERT INTO location_catalog_photos(
         catalog_id,webp,width,height,byte_size,content_hash,source_url,updated_at,
         attribution,license_code,license_url,source_page_url,verified_at,is_approved
       ) VALUES(
         $1,decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==','base64'),
         1,1,46,'qa-approved-photo:' || $1,'https://example.test/' || $1 || '.webp',now(),
         'QA Photographer','cc-by-4.0','https://creativecommons.org/licenses/by/4.0/',$2,now(),true
       ) ON CONFLICT(catalog_id) DO UPDATE SET
         attribution=EXCLUDED.attribution,license_code=EXCLUDED.license_code,
         license_url=EXCLUDED.license_url,source_page_url=EXCLUDED.source_page_url,
         verified_at=EXCLUDED.verified_at,is_approved=true`,
      [id, id === "qa-poi-mir-culture" ? "https://example.test/mir-source" : `https://example.test/${id}-source`],
    );
  }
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

  const stops = [
    [ids.originStop, 1, "07:00", "Москва — отправление", 55.7558, 37.6173, "transit", "foreign-departure", 0],
    [ids.mirStop, 1, "14:00", "Мирский замок", 53.4515, 26.4731, "attraction", "qa-poi-mir-culture", 1],
    [ids.brestStop, 2, "10:00", "Брестская крепость", 52.0839, 23.6566, "attraction", "qa-poi-brest-entertainment", 2],
  ];
  for (const [id, day, time, name, lat, lng, stopType, placeId, position] of stops) {
    await client.query(
      `INSERT INTO route_stops(id,trip_id,day,time,name,description,lat,lng,tags_json,position,stop_type,place_id,source,estimated_duration_minutes)
       VALUES($1,$2,$3,$4,$5,'QA fixture',$6,$7,'[]'::jsonb,$8,$9,$10,'qa-recorded',120)
       ON CONFLICT(id) DO UPDATE SET day=EXCLUDED.day,time=EXCLUDED.time,name=EXCLUDED.name,lat=EXCLUDED.lat,
         lng=EXCLUDED.lng,position=EXCLUDED.position,stop_type=EXCLUDED.stop_type,place_id=EXCLUDED.place_id`,
      [id, ids.groupTrip, day, time, name, lat, lng, position, stopType, placeId]
    );
  }
  await client.query(
    `INSERT INTO route_legs(id,trip_id,from_stop_id,to_stop_id,mode,duration,distance,via,position)
     VALUES($1,$2,$3,$4,'transit','7h','720 km','Минск',0)
     ON CONFLICT(id) DO UPDATE SET duration=EXCLUDED.duration,distance=EXCLUDED.distance`,
    [ids.routeLeg, ids.groupTrip, ids.originStop, ids.mirStop]
  );
  await client.query(
    `INSERT INTO calendar_events(id,trip_id,date,type,title_key,title,tag_key,tag,lines_json,position)
     VALUES($1,$2,'2026-08-10','activity','qa.calendar.mir','Мирский замок','qa.calendar.visit','Visit','[]'::jsonb,0)
     ON CONFLICT(id) DO UPDATE SET date=EXCLUDED.date,title=EXCLUDED.title`, [ids.calendar, ids.groupTrip]
  );
  await client.query(
    `INSERT INTO budget_categories(trip_id,id,limit_amount,spent_amount) VALUES($1,'activities',400,25)
     ON CONFLICT(trip_id,id) DO UPDATE SET limit_amount=EXCLUDED.limit_amount,spent_amount=EXCLUDED.spent_amount`, [ids.groupTrip]
  );
  await client.query(
    `INSERT INTO budget_expenses(id,trip_id,category_id,title,amount,currency,paid_by,split_with,estimated,source,day,item_type)
     VALUES('qa-expense-activity',$1,'activities','QA museum ticket',25,'BYN',$2,ARRAY[$2,$3],false,'qa-fixture',1,'activity')
     ON CONFLICT(id) DO UPDATE SET amount=EXCLUDED.amount`, [ids.groupTrip, ids.organizerA, ids.member]
  );
  await client.query(
    `INSERT INTO messages(id,trip_id,user_id,user_name,text,type,attachments_json,created_at)
     VALUES($1,$2,$3,'QA Organizer A','Deterministic QA chat message','user','[]'::jsonb,now())
     ON CONFLICT(id) DO UPDATE SET text=EXCLUDED.text,is_deleted=false`, [ids.message, ids.groupTrip, ids.organizerA]
  );
  await client.query(
    `INSERT INTO tasks(id,trip_id,title,description,assignee_id,assignee_name,created_by,position)
     VALUES($1,$2,'QA group task','Deterministic task',$3,'QA Member',$4,0)
     ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,completed=false`, [ids.task, ids.groupTrip, ids.member, ids.organizerA]
  );
  await client.query(
    `INSERT INTO trip_invites(trip_id,email,status,sent_at,token) VALUES
      ($1,'qa-active-invite@example.test','pending',now(),'qa-active-invite-token'),
      ($1,'qa-expired-invite@example.test','expired',now()-interval '30 days','qa-expired-invite-token')
     ON CONFLICT(trip_id,email) DO UPDATE SET status=EXCLUDED.status,sent_at=EXCLUDED.sent_at,token=EXCLUDED.token`, [ids.groupTrip]
  );

  for (const [alias, recordType, recordId, metadata] of [
    ["foreign-departure-moscow", "route-stop", ids.originStop, { touristPoi: false, country: "Russia" }],
    ["active-trip-invite", "trip-invite", "qa-active-invite-token", { status: "pending" }],
    ["expired-trip-invite", "trip-invite", "qa-expired-invite-token", { status: "expired" }],
    ["invalid-share-token", "share-token", "qa-invalid-share", { valid: false }],
    ["stale-share-token", "share-token", "qa-stale-share", { stale: true }],
    ["notification-24h", "notification", ids.organizerA, { offsetHours: 24 }],
    ["notification-1h", "notification", ids.organizerA, { offsetHours: 1 }],
  ]) {
    await client.query(
      `INSERT INTO qa_fixture_aliases(alias,record_type,record_id,metadata_json) VALUES($1,$2,$3,$4::jsonb)
       ON CONFLICT(alias) DO UPDATE SET record_type=EXCLUDED.record_type,record_id=EXCLUDED.record_id,
       metadata_json=EXCLUDED.metadata_json,updated_at=now()`, [alias, recordType, recordId, JSON.stringify(metadata)]
    );
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
}

const npmCommand = process.platform === "win32" ? "cmd.exe" : "npm";
const npmArgs = process.platform === "win32" ? ["/d", "/s", "/c", "npm run admin:create"] : ["run", "admin:create"];
const adminResult = spawnSync(npmCommand, npmArgs, {
  cwd: path.join(repoRoot, "client"), env: { ...process.env, ...runtime }, encoding: "utf8", windowsHide: true,
});
if (adminResult.status !== 0) {
  throw new Error(`Payload admin fixture failed: ${(adminResult.stderr || adminResult.stdout).trim()}`);
}

const admin = await pool.query(`SELECT id::text AS id FROM cms.admin_users WHERE lower(email)=lower($1) LIMIT 1`, [runtime.ADMIN_EMAIL]);
if (!admin.rows[0]?.id) throw new Error("Payload admin fixture was not created");
await pool.query(
  `INSERT INTO qa_fixture_aliases(alias,record_type,record_id,metadata_json)
   VALUES('payload-admin','payload-admin',$1,'{}'::jsonb)
   ON CONFLICT(alias) DO UPDATE SET record_id=EXCLUDED.record_id,metadata_json=EXCLUDED.metadata_json,updated_at=now()`,
  [admin.rows[0].id]
);
const counts = await pool.query(`SELECT record_type,count(*)::int AS count FROM qa_fixture_aliases GROUP BY record_type ORDER BY record_type`);
const duplicateCount = await pool.query(`SELECT count(*)::int AS count FROM (SELECT alias FROM qa_fixture_aliases GROUP BY alias HAVING count(*)>1) d`);
if (duplicateCount.rows[0].count !== 0) throw new Error("Duplicate QA fixture aliases detected");
await pool.end();

const manifest = {
  fixtureVersion: 1,
  generatedAt: new Date().toISOString(),
  aliases: [
    "organizer-a", "organizer-b", "member", "outsider", "curator", "unverified", "locked", "payload-admin",
    "personal-trip", "group-trip", "multi-day-trip", "foreign-departure-moscow",
    "active-trip-invite", "expired-trip-invite", "invalid-share-token", "stale-share-token",
    "notification-24h", "notification-1h", ...pois.map(([id]) => id),
  ],
  counts: Object.fromEntries(counts.rows.map((row) => [row.record_type, row.count])),
  deferred: [
    { alias: "supplier-draft", reason: "supplier table is introduced by package 07" },
    { alias: "event-submitted", reason: "event table is introduced by package 07" },
  ],
};
fs.writeFileSync(seedManifestFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`[qa-fixtures] seeded ${manifest.aliases.length} semantic aliases; duplicates=0`);
