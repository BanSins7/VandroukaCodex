const CONTENT_ROLES = ["superadmin", "admin", "content-manager"] as const;
const ADMIN_ROLES = ["superadmin", "admin"] as const;

export const hasCmsRole = (roles: readonly string[] = CONTENT_ROLES) => ({ req }: { req: { user?: unknown } }) =>
  roles.includes(String((req.user as { role?: string } | undefined)?.role ?? ""));

export const canManageContent = hasCmsRole(CONTENT_ROLES);
export const canDeleteContent = hasCmsRole(ADMIN_ROLES);
