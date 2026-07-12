import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { attachAuthCookies } from "@/lib/authCookies";

export async function GET() {
  const session = await auth();
  const vandrouka = session?.vandrouka;
  if (!vandrouka?.accessToken || !vandrouka.refreshToken || !vandrouka.user) {
    return NextResponse.json({ error: "OAuth session exchange failed" }, { status: 401 });
  }

  const response = NextResponse.json(vandrouka);
  return attachAuthCookies(response, vandrouka);
}
