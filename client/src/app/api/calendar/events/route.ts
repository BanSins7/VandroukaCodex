import { NextRequest, NextResponse } from "next/server";

const DEFAULT_API_URL = "http://localhost:4000/api";
const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const backendUrl = new URL(`${BACKEND_API_URL}/events`);
    searchParams.forEach((value, key) => {
      backendUrl.searchParams.set(key, value);
    });

    const res = await fetch(backendUrl.toString(), {
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { events: [], source: "error", note: "Backend returned an error" },
        { status: res.status }
      );
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (err) {
    console.error("[api/calendar/events] proxy error:", err);
    return NextResponse.json(
      { events: [], source: "error", note: "Events service temporarily unavailable" },
      { status: 503 }
    );
  }
}
