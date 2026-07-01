import { NextResponse } from "next/server";

export const ACCESS_COOKIE = "vandrouka.accessToken";
export const REFRESH_COOKIE = "vandrouka.refreshToken";

const secure = process.env.NODE_ENV === "production";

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
