import type { NextRequest } from "next/server";
import { ACCESS_COOKIE } from "@/lib/authCookies";

function backendOrigin() {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

/** No browser-provided userId or service token by itself may grant access to a trip. */
export function browserAccessToken(req: NextRequest): string | undefined {
  return req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]
    ?? req.cookies.get(ACCESS_COOKIE)?.value;
}

export async function requireTripReadAccess(req: NextRequest, tripId: string): Promise<Response | null> {
  const accessToken = browserAccessToken(req);
  if (!accessToken) return Response.json({ code: "AUTH_REQUIRED" }, { status: 401 });
  const serviceToken = process.env.SERVICE_TOKEN;
  if (!serviceToken) return Response.json({ code: "RAG_UNAVAILABLE" }, { status: 503 });
  try {
    const check = await fetch(`${backendOrigin()}/api/rag/authorize-trip`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-token": serviceToken,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ tripId }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (check.ok) return null;
    if (check.status === 401 || check.status === 403 || check.status === 404)
      return Response.json({ code: "TRIP_ACCESS_DENIED" }, { status: check.status });
    return Response.json({ code: "TRIP_ACCESS_UNAVAILABLE" }, { status: 503 });
  } catch {
    return Response.json({ code: "TRIP_ACCESS_UNAVAILABLE" }, { status: 503 });
  }
}
