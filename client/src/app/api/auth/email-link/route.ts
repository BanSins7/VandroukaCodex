import { NextRequest, NextResponse } from "next/server";
import { attachAuthCookies } from "@/lib/authCookies";
import { clientIpHeaders } from "@/lib/backendClientIp";
import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND_API_URL = getBackendApiUrl();

function safeResponse(data: Record<string, unknown>, status: number) {
  const { refreshToken, ...body } = data;
  const response = NextResponse.json(body, { status });
  if (status >= 200 && status < 300 && typeof data.accessToken === "string" && typeof refreshToken === "string") {
    return attachAuthCookies(response, { accessToken: data.accessToken, refreshToken });
  }
  return response;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Valid email required" }, { status: 400 });
  }

  try {
    const res = await fetch(`${BACKEND_API_URL}/auth/email-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...clientIpHeaders(req) },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({})) as Record<string, unknown>;
    return safeResponse(data, res.status);
  } catch {
    return NextResponse.json({ error: "Could not send email code" }, { status: 500 });
  }
}
