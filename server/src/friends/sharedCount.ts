import { query, queryOne } from "../db.js";

const MUTUAL_FRIEND_COUNT_SQL = `
  SELECT COUNT(*)::int AS count
  FROM friendships mine
  INNER JOIN friendships theirs
    ON theirs.friend_id = mine.friend_id
  WHERE mine.user_id = $1
    AND theirs.user_id = $2
    AND mine.friend_id <> $1
    AND mine.friend_id <> $2
`;

/** Number displayed as “mutual friends” on a friend card. */
export async function countSharedTrips(userId: string, friendId: string): Promise<number> {
  const row = await queryOne<{ count: number }>(MUTUAL_FRIEND_COUNT_SQL, [userId, friendId]);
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

/**
 * Kept for existing trip-membership hooks. Mutual-friend counts do not depend on
 * trips anymore, so there is nothing to update when a trip membership changes.
 */
export async function onTripMembershipChanged(_tripId: string, _changedUserId: string): Promise<void> {
  return;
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
