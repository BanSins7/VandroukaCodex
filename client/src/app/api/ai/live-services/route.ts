import { NextRequest, NextResponse } from "next/server";

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

export async function POST(req: NextRequest) {
  const token = process.env.SERVICE_TOKEN;
  if (!token) {
    return NextResponse.json({ items: [], error: "SERVICE_TOKEN missing" }, { status: 200 });
  }

  try {
    const body = await req.json();
    const res = await fetch(`${backendOrigin()}/api/rag/live-services`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(14000),
    });

    if (!res.ok) {
      return NextResponse.json({ items: [] }, { status: 200 });
    }

    return NextResponse.json(await res.json());
  } catch (error) {
    console.warn("[live-services] lookup failed", error);
    return NextResponse.json({ items: [] }, { status: 200 });
  }
}
