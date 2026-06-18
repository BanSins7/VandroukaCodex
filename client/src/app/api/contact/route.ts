import { NextRequest, NextResponse } from "next/server";

const DEFAULT_API_URL = "http://localhost:4000/api";

const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;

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
