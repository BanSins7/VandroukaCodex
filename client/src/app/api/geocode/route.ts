/**
 * Client-facing thin pass-through to the Express geocoder.
 *
 * The browser (and Next.js) calls /api/geocode and /api/geocode/reverse;
 * Next.js forwards to Express (port 4000) which is the only component that
 * actually contacts Nominatim.
 *
 * Keeping this as a thin passthrough means:
 *   - Express remains the single source of truth for cache / throttle.
 *   - The browser never has to know about the internal URL.
 *   - CORS is not an issue because the browser calls its own origin.
 */

import { NextRequest, NextResponse } from "next/server";

const RESOLVER_BASE =
  process.env.VANDROUKA_RESOLVER_URL ?? "http://127.0.0.1:4000";

async function passthrough(req: NextRequest): Promise<NextResponse> {
  const inUrl = new URL(req.url);
  const target = new URL("/api/geocode", RESOLVER_BASE);
  target.search = inUrl.search;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: "resolver-unreachable", detail: (err as Error).message },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  return passthrough(req);
}
