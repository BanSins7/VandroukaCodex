import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { generateSecret, generateURI } from "otplib";
import qrcode from "qrcode";
import { adminErrorResponse, requireAdmin, withTransaction, writeAdminAudit } from "@/admin/server";

// POST /api/admin/2fa/setup
// Requires admin-users session cookie (Payload auth).
// Returns a QR code data URL and provisioning URI to register in an authenticator app.
// The secret is stored but 2FA is NOT enabled until /api/admin/2fa/verify is called.
export async function POST(req: NextRequest) {
  try {
    if (!process.env.PAYLOAD_SECRET?.trim() || !process.env.DATABASE_URL?.trim()) {
      return NextResponse.json({ error: "Payload admin is not configured." }, { status: 503 });
    }

    const admin = await requireAdmin(req.headers);
    const payload = await getPayload({ config });

    const secret = generateSecret();
    const issuer = process.env.ADMIN_TOTP_ISSUER ?? "Vandrouka";
    const otpauthUrl = generateURI({ secret, label: admin.email, issuer });
    const qrDataUrl = await qrcode.toDataURL(otpauthUrl);

    // Save secret (not yet enabling 2FA — verify step does that)
    await payload.update({
      collection: "admin-users",
      id: admin.id,
      data: { totp_secret: secret },
      overrideAccess: true,
    });
    await withTransaction((client) => writeAdminAudit(client, admin, "admin.2fa.setup", "admin_users", String(admin.id),
      { totp_enabled: false }, { totp_enabled: false, secret_rotated: true }));

    return NextResponse.json({ qrDataUrl, otpauthUrl, secret });
  } catch (error) {
    return adminErrorResponse(error);
  }
}
