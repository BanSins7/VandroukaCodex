import { NextRequest, NextResponse } from "next/server";
import {
  REFRESH_COOKIE,
  attachAuthCookies,
  clearAuthCookies,
} from "@/lib/authCookies";

const BACKEND = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** Restore session from httpOnly refresh cookie (dev email login). */
export async function GET(req: NextRequest) {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    return NextResponse.json({ user: null, accessToken: null, refreshToken: null });
  }

  const res = await fetch(`${BACKEND}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const response = NextResponse.json({
      user: null,
      accessToken: null,
      refreshToken: null,
      error: body.error ?? "Session expired",
    });
    return clearAuthCookies(response);
  }

  const meRes = await fetch(`${BACKEND}/api/auth/me`, {
    headers: { Authorization: `Bearer ${body.accessToken}` },
  });
  const user = await meRes.json().catch(() => null);
  if (!meRes.ok || !user) {
    const response = NextResponse.json({
      user: null,
      accessToken: null,
      refreshToken: null,
      error: "User not found",
    });
    return clearAuthCookies(response);
  }

  const response = NextResponse.json({
    user,
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
  });
  return attachAuthCookies(response, {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
  });
}

export async function DELETE(req: NextRequest) {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${BACKEND}/api/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  const response = NextResponse.json({ ok: true });
  return clearAuthCookies(response);
}
