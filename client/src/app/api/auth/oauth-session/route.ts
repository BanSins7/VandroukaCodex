import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { attachAuthCookies } from "@/lib/authCookies";

export async function GET(req: NextRequest) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) return NextResponse.json({ error: "OAuth session is not configured" }, { status: 503 });

  const token = await getToken({ req, secret, secureCookie: process.env.NODE_ENV === "production" });
  const vandrouka = token?.vandrouka;

  if (!vandrouka?.accessToken || !vandrouka.refreshToken || !vandrouka.user) {
    return NextResponse.json({ error: "OAuth session exchange failed" }, { status: 401 });
  }

  const response = NextResponse.json({ accessToken: vandrouka.accessToken, user: vandrouka.user });
  return attachAuthCookies(response, {
    accessToken: vandrouka.accessToken,
    refreshToken: vandrouka.refreshToken,
  });
}
