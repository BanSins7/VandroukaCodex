import { query } from "../db.js";
import type { MessageRow, TaskRow, TripInviteRow, TripMemberRow, TripRow } from "../db/types.js";
import type { TripPermissions } from "../db/types.js";
import { parseCreationState } from "./creationState.js";

export function safeJSON<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === "object") return raw as T;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export async function tripMembers(tripId: string) {
  const map = await tripMembersByTripIds([tripId]);
  return map.get(tripId) ?? [];
}

type MemberApiRow = Awaited<ReturnType<typeof mapMemberRow>>;

function mapMemberRow(
  r: TripMemberRow & { email: string; name: string; avatar: string | null }
) {
  return {
    id: r.user_id,
    name: r.name,
    email: r.email,
    avatar: r.avatar ?? undefined,
    role: r.role,
    joined_at: r.joined_at,
    joinedAt: r.joined_at,
    status: r.status ?? undefined,
    location: r.location ?? undefined,
    preferences: safeJSON(r.preferences_json, null),
  };
}

export async function tripMembersByTripIds(tripIds: string[]): Promise<Map<string, MemberApiRow[]>> {
  const result = new Map<string, MemberApiRow[]>();
  if (tripIds.length === 0) return result;

  const rows = await query<
    TripMemberRow & { email: string; name: string; avatar: string | null }
  >(
    `SELECT tm.trip_id, tm.user_id, tm.role, tm.joined_at, tm.preferences_json, tm.status, tm.location,
            u.email, u.name, u.avatar
     FROM trip_members tm
     JOIN users u ON u.id = tm.user_id
     WHERE tm.trip_id = ANY($1)
     ORDER BY tm.trip_id ASC, tm.joined_at ASC`,
    [tripIds]
  );

  for (const row of rows) {
    const bucket = result.get(row.trip_id) ?? [];
    bucket.push(mapMemberRow(row));
    result.set(row.trip_id, bucket);
  }

  return result;
}

export async function tripInvites(tripId: string) {
  const map = await tripInvitesByTripIds([tripId]);
  return map.get(tripId) ?? [];
}

type InviteApiRow = {
  email: string;
  status: string;
  sentAt: string;
  sent_at: string;
};

function mapInviteRow(r: TripInviteRow): InviteApiRow {
  return {
    email: r.email,
    status: r.status,
    sentAt: r.sent_at,
    sent_at: r.sent_at,
  };
}

export async function tripInvitesByTripIds(tripIds: string[]): Promise<Map<string, InviteApiRow[]>> {
  const result = new Map<string, InviteApiRow[]>();
  if (tripIds.length === 0) return result;

  const rows = await query<TripInviteRow>(
    "SELECT trip_id, email, status, sent_at FROM trip_invites WHERE trip_id = ANY($1)",
    [tripIds]
  );

  for (const row of rows) {
    const bucket = result.get(row.trip_id) ?? [];
    bucket.push(mapInviteRow(row));
    result.set(row.trip_id, bucket);
  }

  return result;
}

export async function tripRolesByTripIds(
  tripIds: string[],
  userId: string
): Promise<Map<string, "organizer" | "member">> {
  const result = new Map<string, "organizer" | "member">();
  if (tripIds.length === 0) return result;

  const rows = await query<{ trip_id: string; role: string }>(
    `SELECT t.id AS trip_id,
            CASE
              WHEN t.owner_id = $2 THEN 'organizer'
              WHEN tm.role = 'organizer' THEN 'organizer'
              ELSE 'member'
            END AS role
     FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = ANY($1) AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripIds, userId]
  );

  for (const row of rows) {
    result.set(row.trip_id, row.role === "organizer" ? "organizer" : "member");
  }

  return result;
}

export type TripLocationPreview = {
  id: string;
  name: string;
  image?: string;
};

export async function tripLocationPreviewsByTripIds(
  tripIds: string[]
): Promise<Map<string, TripLocationPreview[]>> {
  const result = new Map<string, TripLocationPreview[]>();
  if (tripIds.length === 0) return result;

  const rows = await query<{
    trip_id: string;
    id: string;
    name: string;
    image: string | null;
    position: number;
  }>(
    `SELECT trip_id, id, name, image, position
     FROM route_stops
     WHERE trip_id = ANY($1)
     ORDER BY trip_id ASC, position ASC, day ASC, time ASC`,
    [tripIds]
  );

  for (const row of rows) {
    const bucket = result.get(row.trip_id) ?? [];
    if (bucket.length >= 8) continue;
    bucket.push({
      id: row.id,
      name: row.name,
      image: row.image ?? undefined,
    });
    result.set(row.trip_id, bucket);
  }

  return result;
}

export function tripToApi(row: TripRow, permissions?: TripPermissions) {
  return {
    id: row.id,
    owner_id: row.owner_id,
    name: row.name,
    description: row.description ?? "",
    note: row.note ?? "",
    start_date: row.start_date,
    end_date: row.end_date,
    created_at: row.created_at,
    updated_at: row.updated_at,
    total_budget: Number(row.total_budget ?? 0),
    currency: row.currency ?? "USD",
    workspace_mode: row.workspace_mode ?? "solo",
    route: safeJSON(row.route_json, null),
    creationState: parseCreationState(row.creation_state_json) ?? undefined,
    ...(permissions ? { permissions } : {}),
  };
}

export function messageToApi(row: MessageRow) {
  return {
    id: row.id,
    trip_id: row.trip_id,
    user_id: row.user_id,
    user_name: row.user_name,
    user_avatar: row.user_avatar ?? undefined,
    text: row.text,
    type: row.type,
    reply_to: row.reply_to ?? null,
    reactions: safeJSON(row.reactions_json, []),
    poll: safeJSON(row.poll_json, null),
    attachments: safeJSON(row.attachments_json, []),
    created_at: row.created_at,
    edited_at: row.edited_at ?? null,
  };
}

export function taskToApi(row: TaskRow) {
  return {
    id: row.id,
    trip_id: row.trip_id,
    title: row.title,
    description: row.description,
    assignee_id: row.assignee_id,
    assignee_name: row.assignee_name,
    created_by: row.created_by,
    completed: !!row.completed,
    completed_at: row.completed_at,
    completed_by: row.completed_by,
    position: row.position,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function userPublic(u: {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  is_verified?: boolean;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar: u.avatar ?? undefined,
    isVerified: u.is_verified ?? true,
    isGuest: false,
  };
}
