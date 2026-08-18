import { query } from "../db.js";
import { recomputeSharedCountsForUser } from "./sharedCount.js";

export async function ensureFriendship(
  userId: string,
  friendId: string,
  note = "Travel buddy"
): Promise<boolean> {
  if (!userId || !friendId || userId === friendId) return false;

  const rows = await query<{ user_id: string; friend_id: string }>(
    `INSERT INTO friendships (user_id, friend_id, note)
     VALUES ($1, $2, $3), ($2, $1, $3)
     ON CONFLICT (user_id, friend_id) DO NOTHING
     RETURNING user_id, friend_id`,
    [userId, friendId, note]
  );

  try {
    await Promise.all([
      recomputeSharedCountsForUser(userId),
      recomputeSharedCountsForUser(friendId),
    ]);
  } catch (err) {
    console.warn("[friends] mutual-friend count recompute failed:", err);
  }

  return rows.length > 0;
}
