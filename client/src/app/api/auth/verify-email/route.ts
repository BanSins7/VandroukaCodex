import { createHmac } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { attachAuthCookies, loginEmailViaBackend } from "@/lib/authCookies";
import { requireOneOfEnv } from "@/lib/env";

const SECRET = requireOneOfEnv(["AUTH_SECRET", "NEXTAUTH_SECRET"]);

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

  if (!data?.email) {
    return NextResponse.json({ error: "Link invalid or expired" }, { status: 400 });
  }

  try {
    const auth = await loginEmailViaBackend(data.email);
    const response = NextResponse.json(auth);
    return attachAuthCookies(response, {
      accessToken: auth.accessToken,
      refreshToken: auth.refreshToken,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not activate account";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
