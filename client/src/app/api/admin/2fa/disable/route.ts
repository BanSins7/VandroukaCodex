import { NextRequest } from "next/server";
import { getPayload } from "payload";

import config from "@payload-config";
import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req.headers);
    const payload = await getPayload({ config });
    await payload.update({
      collection: "admin-users", id: admin.id, overrideAccess: true,
      data: { totp_enabled: false, totp_secret: null },
    });
    await withTransaction((client) => writeAdminAudit(client, admin, "admin.2fa.disable", "admin_users", String(admin.id),
      { totp_enabled: true }, { totp_enabled: false }));
    return Response.json({ ok: true });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
