import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";
import { verify as totpVerify } from "otplib";

// POST /api/admin/2fa/verify
// Body: { token: "123456" }
// Verifies the TOTP token against the stored secret, then enables 2FA for the user.
export async function POST(req: NextRequest) {
  try {
    if (!process.env.PAYLOAD_SECRET?.trim() || !process.env.DATABASE_URL?.trim()) {
      return NextResponse.json({ error: "Payload admin is not configured." }, { status: 503 });
    }

    const payload = await getPayload({ config });
    const { user } = await payload.auth({ headers: req.headers });

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { token } = await req.json() as { token: string };
    if (!token) {
      return NextResponse.json({ error: "Token required" }, { status: 400 });
    }

    // Fetch full user doc including secret (overrideAccess to bypass read restriction)
    const adminUser = await payload.findByID({
      collection: "admin-users",
      id: user.id as string,
      overrideAccess: true,
    });

    if (!adminUser.totp_secret) {
      return NextResponse.json({ error: "Run /api/admin/2fa/setup first" }, { status: 400 });
    }

    const result = await totpVerify({ token, secret: adminUser.totp_secret as string });
    const valid = result && (result as { valid?: boolean }).valid !== false;
    if (!valid) {
      return NextResponse.json({ error: "Invalid TOTP code" }, { status: 400 });
    }

    await payload.update({
      collection: "admin-users",
      id: user.id as string,
      data: { totp_enabled: true },
      overrideAccess: true,
    });

    return NextResponse.json({ ok: true, message: "2FA enabled" });
  } catch (err) {
    console.error("[2fa/verify]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
