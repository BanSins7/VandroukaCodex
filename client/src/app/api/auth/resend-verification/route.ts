import { NextRequest, NextResponse } from "next/server";

import { getBackendApiUrl } from "@/lib/backendUrl";

const BACKEND_API_URL = getBackendApiUrl();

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
