import { NextResponse } from "next/server";

export const ACCESS_COOKIE = "vandrouka.accessToken";
export const REFRESH_COOKIE = "vandrouka.refreshToken";

const secure = process.env.NODE_ENV === "production";

/** Temporary bypass: skip magic-link email and issue JWT immediately. */
export function isInstantEmailLoginEnabled(): boolean {
  if (process.env.EMAIL_DEV_BYPASS === "true") return true;
  if (process.env.EMAIL_INSTANT_LOGIN === "true") return true;
  if (process.env.EMAIL_INSTANT_LOGIN === "false") return false;
  if (process.env.EMAIL_DEV_BYPASS === "false") return false;
  return process.env.NODE_ENV === "development";
}

export function attachAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string }
): NextResponse {
  response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60,
  });
  response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
  return response;
}

export function clearAuthCookies(response: NextResponse): NextResponse {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE]) {
    response.cookies.set(name, "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 0 });
  }
  return response;
}

export async function loginEmailViaBackend(email: string) {
  const backend = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
  const res = await fetch(`${backend}/api/auth/oauth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: "google",
      providerId: `email:${email}`,
      email,
      name: email.split("@")[0] || "Traveler",
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body.error === "string" ? body.error : "Could not sign in");
  }
  return body as {
    user: { id: string; email: string; name: string; avatar?: string; isVerified?: boolean };
    accessToken: string;
    refreshToken: string;
  };
}
