import { NextRequest, NextResponse } from "next/server";
import { ACCESS_COOKIE, attachAuthCookies } from "@/lib/authCookies";
import { clientIpHeaders } from "@/lib/backendClientIp";
import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND_API_URL = getBackendApiUrl();

function authHeader(req: NextRequest): Record<string, string> {
  const header = req.headers.get("authorization");
  if (header) return { Authorization: header };
  const cookieToken = req.cookies.get(ACCESS_COOKIE)?.value;
  return cookieToken ? { Authorization: `Bearer ${cookieToken}` } : {};
}

function responseWithAuthCookies(data: unknown, status: number): NextResponse {
  const safeData = data && typeof data === "object"
    ? Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([key]) => key !== "refreshToken"))
    : data;
  const response = NextResponse.json(safeData, { status });
  if (
    status >= 200 &&
    status < 300 &&
    data &&
    typeof data === "object" &&
    "accessToken" in data &&
    "refreshToken" in data
  ) {
    const tokens = data as { accessToken: string; refreshToken: string };
    return attachAuthCookies(response, tokens);
  }
  return response;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  try {
    const res = await fetch(`${BACKEND_API_URL}/auth/verify-email?token=${encodeURIComponent(token)}`, {
      method: "GET",
      headers: authHeader(req),
    });
    const data = await res.json().catch(() => ({}));
    return responseWithAuthCookies(data, res.status);
  } catch {
    return NextResponse.json({ error: "Could not verify email" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const hasEmail = typeof body?.email === "string" && body.email.trim().length > 0;
    const res = await fetch(`${BACKEND_API_URL}/auth/verify-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(hasEmail ? {} : authHeader(req)),
        ...clientIpHeaders(req),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return responseWithAuthCookies(data, res.status);
  } catch {
    return NextResponse.json({ error: "Could not verify email" }, { status: 500 });
  }
}
