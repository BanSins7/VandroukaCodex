import { queryOne } from "../db.js";
import type { TripPermissions, TripRow } from "../db/types.js";

export type TripRole = "organizer" | "member" | "curator" | "outsider";

export type TripCapability =
  | "trip:read"
  | "trip:settings"
  | "trip:delete"
  | "workspace:collaborate"
  | "group:manage"
  | "group:leave"
  | "group:restore"
  | "chat:read"
  | "chat:write"
  | "chat:moderate"
  | "route:read"
  | "route:write"
  | "participant-transport:read"
  | "participant-transport:write"
  | "calendar:read"
  | "calendar:write"
  | "budget:read"
  | "budget:write"
  | "tasks:write"
  | "bookings:write"
  | "polls:write"
  | "creation:write";

const ROLE_CAPABILITIES: Record<Exclude<TripRole, "outsider">, ReadonlySet<TripCapability>> = {
  organizer: new Set([
    "trip:read",
    "trip:settings",
    "trip:delete",
    "workspace:collaborate",
    "group:manage",
    "group:restore",
    "chat:read",
    "chat:write",
    "chat:moderate",
    "route:read",
    "route:write",
    "participant-transport:read",
    "participant-transport:write",
    "calendar:read",
    "calendar:write",
    "budget:read",
    "budget:write",
    "tasks:write",
    "bookings:write",
    "polls:write",
    "creation:write",
  ]),
  member: new Set([
    "trip:read",
    "workspace:collaborate",
    "group:leave",
    "chat:read",
    "chat:write",
    "route:read",
    "route:write",
    "participant-transport:read",
    "participant-transport:write",
    "calendar:read",
    "calendar:write",
    "budget:read",
    "budget:write",
    "tasks:write",
    "bookings:write",
    "polls:write",
    "creation:write",
  ]),
  curator: new Set([
    "trip:read",
    "chat:read",
    "chat:write",
    "route:read",
    "participant-transport:read",
    "calendar:read",
    "budget:read",
  ]),
};

const ACTIVE_GROUP_CAPABILITIES = new Set<TripCapability>([
  "trip:settings",
  "workspace:collaborate",
  "group:manage",
  "chat:write",
  "chat:moderate",
  "route:write",
  "participant-transport:write",
  "calendar:write",
  "budget:write",
  "tasks:write",
  "bookings:write",
  "polls:write",
  "creation:write",
]);

export type TripAccess = {
  trip: TripRow;
  role: Exclude<TripRole, "outsider">;
};

export type TripAuthorization =
  | { ok: true; access: TripAccess }
  | {
      ok: false;
      status: 403 | 404 | 409;
      code: "TRIP_NOT_FOUND" | "TRIP_FORBIDDEN" | "GROUP_READ_ONLY";
      error: string;
    };

export function roleCapabilities(role: Exclude<TripRole, "outsider">): ReadonlySet<TripCapability> {
  return ROLE_CAPABILITIES[role];
}

export function hasTripCapability(access: TripAccess, capability: TripCapability): boolean {
  if (!ROLE_CAPABILITIES[access.role].has(capability)) return false;
  const groupStatus = access.trip.group_status ?? "active";
  if (groupStatus !== "active" && ACTIVE_GROUP_CAPABILITIES.has(capability)) return false;
  return true;
}

export async function getTripAccess(tripId: string, userId: string): Promise<TripAccess | null> {
  const row = await queryOne<TripRow & { access_role: Exclude<TripRole, "outsider"> }>(
    `SELECT t.*,
            CASE
              WHEN t.owner_id = $2 THEN 'organizer'
              WHEN tm.user_id IS NOT NULL THEN 'member'
              ELSE 'curator'
            END AS access_role
     FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     LEFT JOIN trip_curator_assignments ca
       ON ca.trip_id = t.id
      AND ca.user_id = $2
      AND ca.status = 'active'
      AND ca.starts_at <= now()
      AND (ca.ends_at IS NULL OR ca.ends_at > now())
     WHERE t.id = $1
       AND (t.owner_id = $2 OR tm.user_id IS NOT NULL OR ca.user_id IS NOT NULL)`,
    [tripId, userId]
  );
  if (!row) return null;
  return { trip: row, role: row.access_role };
}

export async function authorizeTrip(
  tripId: string,
  userId: string,
  capability: TripCapability
): Promise<TripAuthorization> {
  const access = await getTripAccess(tripId, userId);
  if (!access) {
    return { ok: false, status: 404, code: "TRIP_NOT_FOUND", error: "Trip not found" };
  }
  if (hasTripCapability(access, capability)) return { ok: true, access };
  if ((access.trip.group_status ?? "active") !== "active" && ACTIVE_GROUP_CAPABILITIES.has(capability)) {
    return {
      ok: false,
      status: 409,
      code: "GROUP_READ_ONLY",
      error: "Group is closed and read-only",
    };
  }
  return { ok: false, status: 403, code: "TRIP_FORBIDDEN", error: "Forbidden" };
}

export async function isTripMember(tripId: string, userId: string): Promise<boolean> {
  return (await authorizeTrip(tripId, userId, "chat:read")).ok;
}

export async function getUserTrip(
  tripId: string,
  userId: string
): Promise<TripRow | undefined> {
  return queryOne<TripRow>(
    `SELECT t.* FROM trips t
     LEFT JOIN trip_members tm ON tm.trip_id = t.id AND tm.user_id = $2
     WHERE t.id = $1 AND (t.owner_id = $2 OR tm.user_id IS NOT NULL)`,
    [tripId, userId]
  );
}

export async function getMemberRole(
  tripId: string,
  userId: string
): Promise<"organizer" | "member" | null> {
  const access = await getTripAccess(tripId, userId);
  if (!access || access.role === "curator") return null;
  return access.role;
}

export function tripPermissions(
  trip: TripRow,
  userId: string,
  role: Exclude<TripRole, "outsider">
): TripPermissions {
  const access = { trip, role };
  return {
    role,
    can_edit: hasTripCapability(access, "workspace:collaborate"),
    can_invite: hasTripCapability(access, "group:manage"),
    can_delete: trip.owner_id === userId && hasTripCapability(access, "trip:delete"),
    can_leave: hasTripCapability(access, "group:leave"),
    can_chat: hasTripCapability(access, "chat:write"),
    can_edit_route: hasTripCapability(access, "route:write"),
    can_edit_participant_transport: hasTripCapability(access, "participant-transport:write"),
    can_edit_calendar: hasTripCapability(access, "calendar:write"),
    can_edit_budget: hasTripCapability(access, "budget:write"),
    group_status: trip.group_status ?? "active",
  };
}

export async function assertTripMember(
  tripId: string,
  userId: string,
  capability: TripCapability = "trip:read"
): Promise<TripAccess | null> {
  const result = await authorizeTrip(tripId, userId, capability);
  if (!result.ok || result.access.role === "curator") return null;
  return result.access;
}
