import { createHmac, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { attachAuthCookies, isInstantEmailLoginEnabled, loginEmailViaBackend } from "@/lib/authCookies";
import { requireOneOfEnv } from "@/lib/env";

const SECRET = requireOneOfEnv(["AUTH_SECRET", "NEXTAUTH_SECRET"]);
const FRONTEND = process.env.NEXTAUTH_URL ?? process.env.FRONTEND_URL ?? "http://localhost:3000";

function base64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

function sign(payload: string) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

function createToken(email: string) {
  const payload = base64url(JSON.stringify({
    email,
    nonce: randomUUID(),
    exp: Date.now() + 1000 * 60 * 30,
  }));
  return `${payload}.${sign(payload)}`;
}

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function POST(req: NextRequest) {
  const { email } = await req.json().catch(() => ({ email: "" }));
  const normalized = String(email ?? "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return NextResponse.json({ error: "Valid email required" }, { status: 400 });
  }

  // Temporary bypass: no SMTP — instant JWT + httpOnly cookies (see EMAIL_DEV_BYPASS).
  if (isInstantEmailLoginEnabled()) {
    console.log("[auth/email-link] email bypass active, instant login for:", normalized);
    try {
      const auth = await loginEmailViaBackend(normalized);
      const response = NextResponse.json({
        ok: true,
        instant: true,
        message: "Signed in.",
        user: auth.user,
        accessToken: auth.accessToken,
        refreshToken: auth.refreshToken,
      });
      return attachAuthCookies(response, {
        accessToken: auth.accessToken,
        refreshToken: auth.refreshToken,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not sign in";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  const token = createToken(normalized);
  const link = `${FRONTEND}/verify-email?token=${encodeURIComponent(token)}`;

  if (!smtpConfigured()) {
    return NextResponse.json(
      { error: "SMTP env missing. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM." },
      { status: 500 },
    );
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "Vandrouka <noreply@vandrouka.by>",
    to: normalized,
    subject: "Your Vandrouka login link",
    html: `
      <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px;border:1px solid #eadfe6;border-radius:18px;background:#fbf8f7;color:#2b2529">
        <h1 style="margin:0 0 12px;color:#74456d">Confirm your Vandrouka account</h1>
        <p style="line-height:1.6">Use this secure link to continue into Vandrouka. Link expires in 30 minutes.</p>
        <a href="${link}" style="display:inline-block;margin-top:14px;padding:13px 20px;border-radius:10px;background:#74456d;color:#fff;text-decoration:none;font-weight:700">Open Vandrouka</a>
      </div>
    `,
  });

  return NextResponse.json({ ok: true, message: "Confirmation link sent. Check your inbox." });
}
