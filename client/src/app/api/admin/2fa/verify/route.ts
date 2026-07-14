import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { verify as totpVerify } from "otplib";
import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

// POST /api/admin/2fa/verify
// Body: { token: "123456" }
// Verifies the TOTP token against the stored secret, then enables 2FA for the user.
export async function POST(req: NextRequest) {
  try {
    if (!process.env.PAYLOAD_SECRET?.trim() || !process.env.DATABASE_URL?.trim()) {
      return NextResponse.json({ error: "Payload admin is not configured." }, { status: 503 });
    }

    const admin = await requireAdmin(req.headers);
    const payload = await getPayload({ config });

    const { token } = await req.json() as { token: string };
    if (!/^\d{6}$/.test(token ?? "")) {
      return NextResponse.json({ error: "Введите шестизначный код" }, { status: 400 });
    }

    // Fetch full user doc including secret (overrideAccess to bypass read restriction)
    const adminUser = await payload.findByID({
      collection: "admin-users",
      id: admin.id,
      overrideAccess: true,
    });

    if (!adminUser.totp_secret) {
      return NextResponse.json({ error: "Сначала начните настройку 2FA" }, { status: 400 });
    }

    const result = await totpVerify({ token, secret: adminUser.totp_secret as string });
    const valid = result && (result as { valid?: boolean }).valid !== false;
    if (!valid) {
      return NextResponse.json({ error: "Неверный код 2FA" }, { status: 400 });
    }

    await payload.update({
      collection: "admin-users",
      id: admin.id,
      data: { totp_enabled: true },
      overrideAccess: true,
    });
    await withTransaction((client) => writeAdminAudit(client, admin, "admin.2fa.enable", "admin_users", String(admin.id),
      { totp_enabled: false }, { totp_enabled: true }));

    return NextResponse.json({ ok: true, message: "2FA enabled" });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
