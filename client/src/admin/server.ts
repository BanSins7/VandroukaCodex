import "server-only";

import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { getPayload } from "payload";
import { ZodError } from "zod";

import config from "@payload-config";
import { requireServerEnv } from "@/lib/env";
import { ADMIN_ROLES, isAdminRole, type AdminRole } from "./rolePolicy";

export { ADMIN_ROLES, type AdminRole } from "./rolePolicy";

export type AdminSession = {
  id: string | number;
  email: string;
  name: string;
  role: AdminRole;
};

let pool: Pool | undefined;

export function adminPool(): Pool {
  pool ??= new Pool({ connectionString: requireServerEnv("DATABASE_URL"), max: 8 });
  return pool;
}

export async function requireAdmin(
  headers: Headers,
  allowed: readonly AdminRole[] = ADMIN_ROLES,
): Promise<AdminSession> {
  const payload = await getPayload({ config });
  const { user } = await payload.auth({ headers });
  if (!user) throw new AdminHttpError(401, "Требуется вход в админ-панель");

  const adminUser = user as unknown as { email?: string; name?: string; role?: string };
  const rawRole = adminUser.role;
  if (!isAdminRole(rawRole) || !allowed.includes(rawRole)) {
    throw new AdminHttpError(403, "Недостаточно прав");
  }

  return {
    id: user.id,
    email: String(adminUser.email ?? ""),
    name: String(adminUser.name ?? "Администратор"),
    role: rawRole,
  };
}

export class AdminHttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function withTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await adminPool().connect();
  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function writeAdminAudit(
  client: PoolClient,
  admin: AdminSession,
  action: string,
  resource: string,
  resourceId: string,
  beforeValue: QueryResultRow | null,
  afterValue: QueryResultRow | null,
): Promise<void> {
  await client.query(
    `INSERT INTO public.admin_audit_log
       (admin_id, admin_email, admin_role, action, resource, resource_id, before_json, after_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
    [
      String(admin.id),
      admin.email,
      admin.role,
      action,
      resource,
      resourceId,
      beforeValue ? JSON.stringify(beforeValue) : null,
      afterValue ? JSON.stringify(afterValue) : null,
    ],
  );
}

export async function writeAdminAuditEvent(
  admin: AdminSession,
  action: string,
  resource: string,
  resourceId: string,
  beforeValue: QueryResultRow | null,
  afterValue: QueryResultRow | null,
): Promise<void> {
  await adminPool().query(
    `INSERT INTO public.admin_audit_log
       (admin_id, admin_email, admin_role, action, resource, resource_id, before_json, after_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)`,
    [
      String(admin.id),
      admin.email,
      admin.role,
      action,
      resource,
      resourceId,
      beforeValue ? JSON.stringify(beforeValue) : null,
      afterValue ? JSON.stringify(afterValue) : null,
    ],
  );
}

export function adminErrorResponse(error: unknown): Response {
  if (error instanceof AdminHttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const issue = error.issues[0]?.message;
    const message = issue && issue !== "Invalid input" ? issue : "Некорректные данные";
    return Response.json({ error: message }, { status: 400 });
  }
  console.error("[admin-api]", error);
  return Response.json({ error: "Не удалось выполнить запрос" }, { status: 500 });
}

export function csvResponse(rows: QueryResultRow[], filename: string): Response {
  if (rows.length === 0) {
    return new Response("", {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename=\"${filename}\"` },
    });
  }
  const columns = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const raw = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    // Prevent spreadsheet formula execution when an exported user-controlled
    // cell is opened in Excel or Google Sheets.
    const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
    return `\"${safe.replaceAll('"', '""')}\"`;
  };
  const body = [columns.map(escape).join(","), ...rows.map((row) => columns.map((key) => escape(row[key])).join(","))].join("\n");
  return new Response(`\uFEFF${body}`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename=\"${filename}\"` },
  });
}
