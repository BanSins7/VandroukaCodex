import type { PayloadRequest } from "payload";

type AuditValue = Record<string, unknown> | null;

export async function writePayloadAudit(
  req: PayloadRequest,
  action: string,
  resource: string,
  resourceId: string | number,
  beforeValue: AuditValue,
  afterValue: AuditValue,
): Promise<void> {
  if (!req.user) return;
  const db = req.payload.db as unknown as {
    pool?: { query: (sql: string, params: unknown[]) => Promise<unknown> };
  };
  if (!db.pool) throw new Error("Payload audit requires PostgreSQL pool");
  await db.pool.query(
    `INSERT INTO public.admin_audit_log
      (admin_id, admin_email, admin_role, action, resource, resource_id, before_json, after_json)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`,
    [
      String(req.user.id), String((req.user as { email?: string }).email ?? ""),
      String((req.user as { role?: string }).role ?? ""), action, resource, String(resourceId),
      beforeValue ? JSON.stringify(beforeValue) : null,
      afterValue ? JSON.stringify(afterValue) : null,
    ],
  );
}
