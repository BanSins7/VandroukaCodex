import { clientQuery, query, queryOne } from "../db.js";
import type { DbClient } from "../db/pool.js";
import { uuid } from "../lib/ids.js";
import { onTripMembershipChanged } from "../friends/sharedCount.js";

const TRIP_SUMMARY_MARKER = "__trip_summary__";

const DEFAULT_BUDGET_CATEGORIES = [
  "transport",
  "accommodation",
  "food",
  "activities",
  "insurance",
  "souvenirs",
  "connectivity",
  "shopping",
  "other",
] as const;

export async function seedTripWorkspace(
  client: DbClient,
  tripId: string,
  ownerId: string,
  tripName: string
): Promise<void> {
  const msgId = uuid();
  await client.query(
    `INSERT INTO messages (id, trip_id, user_id, user_name, text, type, attachments_json)
     VALUES ($1, $2, $3, 'System', $4, 'system', $5)`,
    [msgId, tripId, ownerId, TRIP_SUMMARY_MARKER, JSON.stringify([{ type: "trip-summary" }])]
  );

  for (const categoryId of DEFAULT_BUDGET_CATEGORIES) {
    await client.query(
      `INSERT INTO budget_categories (trip_id, id, limit_amount, spent_amount)
       VALUES ($1, $2, 0, 0)
       ON CONFLICT DO NOTHING`,
      [tripId, categoryId]
    );
  }

  const noteId = uuid();
  await client.query(
    `INSERT INTO trip_notes (
       id, trip_id, title, preview, intro, created_by
     ) VALUES ($1, $2, $3, '', '', $4)`,
    [noteId, tripId, `${tripName} — новая заметка`, ownerId]
  );
}

export async function ensureMember(
  tripId: string,
  userId: string,
  role: string,
  status: string | null
): Promise<void> {
  const inserted = await query<{ user_id: string }>(
    `INSERT INTO trip_members (trip_id, user_id, role, joined_at, status)
     VALUES ($1, $2, $3, now(), $4)
     ON CONFLICT (trip_id, user_id) DO NOTHING
     RETURNING user_id`,
    [tripId, userId, role, status]
  );
  if (inserted.length > 0) {
    void onTripMembershipChanged(tripId, userId).catch((err) => {
      console.warn("[sharedCount] recompute after ensureMember failed:", err);
    });
  }
}

export async function touchTrip(tripId: string): Promise<void> {
  await query("UPDATE trips SET updated_at = now() WHERE id = $1", [tripId]);
}

export async function getUser(id: string) {
  return queryOne<{
    id: string;
    email: string;
    name: string;
    avatar: string | null;
  }>("SELECT id, email, name, avatar FROM users WHERE id = $1", [id]);
}

export { clientQuery };
