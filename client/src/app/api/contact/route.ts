import { NextRequest, NextResponse } from "next/server";

import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND_API_URL = getBackendApiUrl();

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const res = await fetch(`${BACKEND_API_URL}/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    console.error("[api/contact]", err);
    return NextResponse.json({ error: "Не удалось отправить сообщение" }, { status: 500 });
  }
}
