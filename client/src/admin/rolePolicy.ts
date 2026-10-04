export const ADMIN_ROLES = ["superadmin", "admin", "content-manager", "moderator"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_SETS = {
  all: ADMIN_ROLES,
  operations: ["superadmin", "admin"],
  content: ["superadmin", "admin", "content-manager"],
  moderation: ["superadmin", "admin", "moderator"],
  superadmin: ["superadmin"],
} as const satisfies Record<string, readonly AdminRole[]>;

export const RESOURCE_ROLE_POLICY = {
  users: ROLE_SETS.operations,
  trips: ROLE_SETS.operations,
  messages: ROLE_SETS.moderation,
  members: ROLE_SETS.operations,
  invites: ROLE_SETS.operations,
  friends: ROLE_SETS.operations,
  bookings: ROLE_SETS.operations,
  notifications: ROLE_SETS.operations,
  "escort-requests": ROLE_SETS.operations,
  "partner-requests": ROLE_SETS.content,
  "billing-payments": ROLE_SETS.operations,
  "billing-subscriptions": ROLE_SETS.operations,
  news: ROLE_SETS.content,
  catalog: ROLE_SETS.content,
  "rag-health": ROLE_SETS.operations,
  audit: ROLE_SETS.superadmin,
} as const;

export function isAdminRole(value: unknown): value is AdminRole {
  return ADMIN_ROLES.includes(String(value) as AdminRole);
}

export function roleAllowed(value: unknown, allowed: readonly AdminRole[]): boolean {
  return isAdminRole(value) && allowed.includes(value);
}
