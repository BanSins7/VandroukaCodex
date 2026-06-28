import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  attachAuthCookies,
  clearAuthCookies,
  loginEmailViaBackend,
} from "@/lib/authCookies";

const BACKEND = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");

/** Restore session from httpOnly refresh cookie (dev email login). */
export async function GET(req: NextRequest) {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    return NextResponse.json({ error: "No session" }, { status: 401 });
  }

  const res = await fetch(`${BACKEND}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const response = NextResponse.json({ error: body.error ?? "Session expired" }, { status: 401 });
    return clearAuthCookies(response);
  }

  const meRes = await fetch(`${BACKEND}/api/auth/me`, {
    headers: { Authorization: `Bearer ${body.accessToken}` },
  });
  const user = await meRes.json().catch(() => null);
  if (!meRes.ok || !user) {
    const response = NextResponse.json({ error: "User not found" }, { status: 401 });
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

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  return clearAuthCookies(response);
}
