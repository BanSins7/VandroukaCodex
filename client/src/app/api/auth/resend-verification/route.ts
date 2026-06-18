import { NextRequest, NextResponse } from "next/server";

const DEFAULT_API_URL = "http://localhost:4000/api";

const BACKEND_API_URL = process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;

export async function POST(req: NextRequest) {
  try {
    const authorization = req.headers.get("authorization") ?? req.headers.get("cookie") ?? "";
    const res = await fetch(`${BACKEND_API_URL}/auth/resend-verification`, {
      method: "POST",
      headers: { authorization },
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: "Не удалось отправить письмо" }, { status: 500 });
  }
}
