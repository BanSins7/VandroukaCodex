import { NextRequest, NextResponse } from "next/server";

import { ACCESS_COOKIE } from "@/lib/authCookies";
import { clientIpHeaders } from "@/lib/backendClientIp";
import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND_API_URL = getBackendApiUrl();

function authHeader(req: NextRequest): Record<string, string> {
  const header = req.headers.get("authorization");
  if (header) return { Authorization: header };
  const cookieToken = req.cookies.get(ACCESS_COOKIE)?.value;
  return cookieToken ? { Authorization: `Bearer ${cookieToken}` } : {};
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const hasEmail = typeof body?.email === "string" && body.email.trim().length > 0;
    const res = await fetch(`${BACKEND_API_URL}/auth/verification-code`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(hasEmail ? {} : authHeader(req)),
        ...clientIpHeaders(req),
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Could not send verification code" }, { status: 500 });
  }
}
