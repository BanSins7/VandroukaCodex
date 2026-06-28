import { createHmac } from "crypto";
import { NextRequest, NextResponse } from "next/server";

const SECRET = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "vandrouka-dev-secret";
const BACKEND = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");

function sign(payload: string) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

function parseToken(token: string) {
  const [payload, signature] = token.split(".");
  if (!payload || !signature || sign(payload) !== signature) return null;

  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
    email?: string;
    exp?: number;
  };

  if (!data.email || !data.exp || Date.now() > data.exp) return null;
  return data;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const data = parseToken(token);

  if (!data) {
    return NextResponse.json({ error: "Link invalid or expired" }, { status: 400 });
  }

  const res = await fetch(`${BACKEND}/api/auth/oauth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: "google",
      providerId: `email:${data.email}`,
      email: data.email,
      name: data.email.split("@")[0],
      avatar: null,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json({ error: body.error ?? "Could not activate account" }, { status: res.status });
  }

  return NextResponse.json(body);
}
