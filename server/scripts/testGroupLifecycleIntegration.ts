import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const parsedUrl = new URL(databaseUrl);
const databaseName = parsedUrl.pathname.replace(/^\//, "").toLowerCase();
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(parsedUrl.hostname) || !/(qa|test)/.test(databaseName)) {
  throw new Error("Refusing group lifecycle integration test outside a local QA/test database");
}

const { pool } = await import("../src/db/pool.js");
const {
  GroupServiceError,
  acceptGroupInvite,
  createGroupInvites,
  generateInviteToken,
  hashInviteToken,
} = await import("../src/trips/groupService.js");
const { authorizeTrip } = await import("../src/trips/access.js");

const ids = Array.from({ length: 11 }, () => randomUUID());
const [ownerId, ...memberIds] = ids;
const tripId = randomUUID();
const legacyTripId = randomUUID();
const curatorId = memberIds[9]!;

try {
  const migration = await pool.query("SELECT to_regclass('trip_group_invites') AS table_name");
  assert(migration.rows[0]?.table_name, "migration 031 is not applied");

  for (const [index, userId] of ids.entries()) {
    await pool.query(
      `INSERT INTO users (id, email, password_hash, name, is_verified)
       VALUES ($1,$2,'qa-not-a-login-hash',$3,true)`,
      [userId, `qa-release-group-${userId}@example.test`, `QA group user ${index}`]
    );
  }

  await pool.query(
    `INSERT INTO trips (id, owner_id, name, description, workspace_mode, group_status)
     VALUES ($1,$2,'qa-release-group-concurrency','', 'group', 'active')`,
    [tripId, ownerId]
  );
  for (const [index, userId] of [ownerId, ...memberIds.slice(0, 6)].entries()) {
    await pool.query(
      `INSERT INTO trip_members (trip_id, user_id, role, status)
       VALUES ($1,$2,$3,'ready')`,
      [tripId, userId, index === 0 ? "organizer" : "member"]
    );
  }

  const tokenA = generateInviteToken();
  const tokenB = generateInviteToken();
  await pool.query(
    `INSERT INTO trip_group_invites
       (id, trip_id, token_hash, status, expires_at, created_by)
     VALUES ($1,$3,$4,'pending',now()+interval '1 day',$5),
            ($2,$3,$6,'pending',now()+interval '1 day',$5)`,
    [randomUUID(), randomUUID(), tripId, hashInviteToken(tokenA), ownerId, hashInviteToken(tokenB)]
  );

  const concurrent = await Promise.allSettled([
    acceptGroupInvite(tokenA, memberIds[6]!),
    acceptGroupInvite(tokenB, memberIds[7]!),
  ]);
  const accepted = concurrent.filter((result) => result.status === "fulfilled");
  const rejected = concurrent.filter((result) => result.status === "rejected");
  assert.equal(accepted.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0]?.status === "rejected" && rejected[0].reason instanceof GroupServiceError);
  assert.equal(rejected[0]?.status === "rejected" ? rejected[0].reason.code : "", "GROUP_FULL");
  const finalCount = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM trip_members WHERE trip_id=$1",
    [tripId]
  );
  assert.equal(Number(finalCount.rows[0]?.count), 8);

  await pool.query(
    `INSERT INTO trip_curator_assignments
       (id, trip_id, user_id, assigned_by, status, starts_at)
     VALUES ($1,$2,$3,'qa-admin','active',now())`,
    [randomUUID(), tripId, curatorId]
  );
  assert.equal((await authorizeTrip(tripId, curatorId, "route:read")).ok, true);
  assert.equal((await authorizeTrip(tripId, curatorId, "route:write")).ok, false);
  await pool.query(
    "UPDATE trip_curator_assignments SET status='revoked', revoked_at=now() WHERE trip_id=$1 AND user_id=$2",
    [tripId, curatorId]
  );
  assert.equal((await authorizeTrip(tripId, curatorId, "route:read")).ok, false);

  await pool.query(
    `INSERT INTO trips (id, owner_id, name, description, workspace_mode, group_status)
     VALUES ($1,$2,'qa-release-group-legacy-over-eight','', 'group', 'active')`,
    [legacyTripId, ownerId]
  );
  for (const [index, userId] of [ownerId, ...memberIds.slice(0, 8)].entries()) {
    await pool.query(
      `INSERT INTO trip_members (trip_id, user_id, role, status)
       VALUES ($1,$2,$3,'ready')`,
      [legacyTripId, userId, index === 0 ? "organizer" : "member"]
    );
  }
  await assert.rejects(
    createGroupInvites(legacyTripId, ownerId, [null]),
    (error: unknown) => error instanceof GroupServiceError && error.code === "GROUP_FULL"
  );
  const preserved = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM trip_members WHERE trip_id=$1",
    [legacyTripId]
  );
  assert.equal(Number(preserved.rows[0]?.count), 9);

  console.log("group lifecycle integration: 14/14 assertions passed");
} finally {
  await pool.query("DELETE FROM trips WHERE id = ANY($1::text[])", [[tripId, legacyTripId]]).catch(async () => {
    await pool.query("DELETE FROM trips WHERE id IN ($1,$2)", [tripId, legacyTripId]);
  });
  await pool.query("DELETE FROM users WHERE id = ANY($1::text[])", [ids]).catch(async () => {
    for (const id of ids) await pool.query("DELETE FROM users WHERE id=$1", [id]);
  });
  await pool.end();
}
