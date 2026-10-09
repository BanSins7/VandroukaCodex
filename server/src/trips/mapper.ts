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
    membershipId: r.membership_id,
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
    `SELECT tm.trip_id, tm.user_id, tm.membership_id, tm.role, tm.joined_at, tm.preferences_json, tm.status, tm.location,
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
  id: string;
  email: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
};

function mapInviteRow(r: TripInviteRow): InviteApiRow {
  return {
    id: r.id,
    email: r.email,
    status: r.status,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function tripInvitesByTripIds(tripIds: string[]): Promise<Map<string, InviteApiRow[]>> {
  const result = new Map<string, InviteApiRow[]>();
  if (tripIds.length === 0) return result;

  const rows = await query<TripInviteRow>(
    `SELECT id, trip_id, email, role, token_hash, status, expires_at, created_by,
            accepted_by, responded_by, accepted_at, responded_at, revoked_at, created_at, updated_at
     FROM trip_group_invites WHERE trip_id = ANY($1)
     ORDER BY created_at DESC`,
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
): Promise<Map<string, "organizer" | "member" | "curator">> {
  const result = new Map<string, "organizer" | "member" | "curator">();
  if (tripIds.length === 0) return result;

  const rows = await query<{ trip_id: string; role: string }>(
    `SELECT t.id AS trip_id,
            CASE
              WHEN t.owner_id = $2 THEN 'organizer'
              WHEN tm.role = 'organizer' THEN 'organizer'
              WHEN tm.user_id IS NOT NULL THEN 'member'
              ELSE 'curator'
            END AS role
     FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     LEFT JOIN trip_curator_assignments ca
       ON ca.trip_id = t.id AND ca.user_id = $2 AND ca.status = 'active'
      AND ca.starts_at <= now() AND (ca.ends_at IS NULL OR ca.ends_at > now())
     WHERE t.id = ANY($1) AND (t.owner_id = $2 OR tm.user_id IS NOT NULL OR ca.user_id IS NOT NULL)`,
    [tripIds, userId]
  );

  for (const row of rows) {
    result.set(
      row.trip_id,
      row.role === "organizer" ? "organizer" : row.role === "curator" ? "curator" : "member"
    );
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

/** PostgreSQL DATE is a calendar day; never serialize a pg Date as UTC ISO. */
export function tripCalendarDay(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  }
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T| )/.exec(value.trim());
  return match?.[1] ?? null;
}

export function tripToApi(row: TripRow, permissions?: TripPermissions) {
  return {
    id: row.id,
    owner_id: row.owner_id,
    name: row.name,
    description: row.description ?? "",
    note: row.note ?? "",
    start_date: tripCalendarDay(row.start_date),
    end_date: tripCalendarDay(row.end_date),
    created_at: row.created_at,
    updated_at: row.updated_at,
    total_budget: Number(row.total_budget ?? 0),
    currency: row.currency ?? "USD",
    workspace_mode: row.workspace_mode ?? "solo",
    group_status: row.group_status ?? "active",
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
    author_role: row.author_role,
    reply_to: row.reply_to ?? null,
    reactions: safeJSON(row.reactions_json, []),
    poll: safeJSON(row.poll_json, null),
    attachments: safeJSON(row.attachments_json, []),
    created_at: row.created_at,
    edited_at: row.edited_at ?? null,
    client_message_key: row.client_message_key ?? null,
    mentions: safeJSON<string[]>(row.mentions_json, []),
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
