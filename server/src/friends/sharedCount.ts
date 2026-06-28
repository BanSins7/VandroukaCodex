import { query, queryOne } from "../db.js";

const SHARED_COUNT_SQL = `
  SELECT COUNT(*)::int AS count
  FROM (
    SELECT tm1.trip_id
    FROM trip_members tm1
    INNER JOIN trip_members tm2
      ON tm2.trip_id = tm1.trip_id AND tm2.user_id = $2
    WHERE tm1.user_id = $1
    UNION
    SELECT t.id AS trip_id
    FROM trips t
    INNER JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
    WHERE t.owner_id = $1
    UNION
    SELECT t.id AS trip_id
    FROM trips t
    INNER JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $1
    WHERE t.owner_id = $2
  ) shared_trips
`;

export async function countSharedTrips(userId: string, friendId: string): Promise<number> {
  const row = await queryOne<{ count: number }>(SHARED_COUNT_SQL, [userId, friendId]);
  return row?.count ?? 0;
}

export async function recomputeSharedCount(userId: string, friendId: string): Promise<number> {
  const count = await countSharedTrips(userId, friendId);
  await query(
    `UPDATE friendships SET shared_count = $1
     WHERE (user_id = $2 AND friend_id = $3) OR (user_id = $3 AND friend_id = $2)`,
    [count, userId, friendId]
  );
  return count;
}

export async function recomputeSharedCountsForUser(userId: string): Promise<void> {
  const friends = await query<{ friend_id: string }>(
    "SELECT friend_id FROM friendships WHERE user_id = $1",
    [userId]
  );
  await Promise.all(friends.map((f) => recomputeSharedCount(userId, f.friend_id)));
}

export async function onTripMembershipChanged(tripId: string, changedUserId: string): Promise<void> {
  const rows = await query<{ user_id: string }>(
    `SELECT owner_id AS user_id FROM trips WHERE id = $1
     UNION
     SELECT user_id FROM trip_members WHERE trip_id = $1`,
    [tripId]
  );
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  await Promise.all(
    userIds
      .filter((id) => id !== changedUserId)
      .map((otherId) => recomputeSharedCount(changedUserId, otherId))
  );
}

export async function backfillAllSharedCounts(): Promise<void> {
  const rows = await query<{ user_id: string; friend_id: string }>(
    "SELECT user_id, friend_id FROM friendships"
  );
  const seen = new Set<string>();
  for (const row of rows) {
    const key = [row.user_id, row.friend_id].sort().join(":");
    if (seen.has(key)) continue;
    seen.add(key);
    await recomputeSharedCount(row.user_id, row.friend_id);
  }
}
