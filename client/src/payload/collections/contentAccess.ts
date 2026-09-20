import { ROLE_SETS } from "@/admin/rolePolicy";

export const hasCmsRole = (roles: readonly string[] = ROLE_SETS.content) => ({ req }: { req: { user?: unknown } }) =>
  roles.includes(String((req.user as { role?: string } | undefined)?.role ?? ""));

export const canManageContent = hasCmsRole(ROLE_SETS.content);
export const canDeleteContent = hasCmsRole(ROLE_SETS.operations);
export const canModerateContent = hasCmsRole(ROLE_SETS.all);
