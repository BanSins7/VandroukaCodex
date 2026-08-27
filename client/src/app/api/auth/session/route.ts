import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  attachAuthCookies,
  clearAuthCookies,
} from "@/lib/authCookies";

const BACKEND = (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");

type RefreshPayload = {
  accessToken: string;
  refreshToken: string;
};

const refreshInFlight = new Map<string, Promise<{ response: Response; body: Record<string, unknown> }>>();

async function backendJson(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  return { response, body };
}

async function refreshOnce(refreshToken: string) {
  const existing = refreshInFlight.get(refreshToken);
  if (existing) return existing;

  const pending = backendJson(`${BACKEND}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  }).finally(() => {
    refreshInFlight.delete(refreshToken);
  });
  refreshInFlight.set(refreshToken, pending);
  return pending;
}

function unavailable(error = "Session service temporarily unavailable") {
  return NextResponse.json({ error }, { status: 503 });
}

async function fetchUser(accessToken: string) {
  return backendJson(`${BACKEND}/api/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/** Restore session from httpOnly cookies without rotating a refresh token on every GET. */
export async function GET(req: NextRequest) {
  const currentAccess = req.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;

  // Most session probes happen while the short-lived access token is still valid.
  // Reuse it so multiple tabs do not race a single-use refresh token.
  if (currentAccess) {
    try {
      const me = await fetchUser(currentAccess);
      if (me.response.ok && me.body) {
        return NextResponse.json({
          user: me.body,
          accessToken: currentAccess,
          refreshToken: refreshToken ?? null,
        });
      }
      if (me.response.status >= 500) return unavailable();
      if (![401, 403].includes(me.response.status)) {
        return NextResponse.json({ error: me.body.error ?? "Session check failed" }, { status: me.response.status });
      }
    } catch {
      return unavailable();
    }
  }

  if (!refreshToken) {
    const response = NextResponse.json({ user: null, accessToken: null, refreshToken: null });
    return currentAccess ? clearAuthCookies(response) : response;
  }

  try {
    const refreshed = await refreshOnce(refreshToken);
    if (!refreshed.response.ok) {
      if (refreshed.response.status >= 500) return unavailable();
      const response = NextResponse.json({
        user: null,
        accessToken: null,
        refreshToken: null,
        error: refreshed.body.error ?? "Session expired",
      }, { status: refreshed.response.status });
      return [401, 403].includes(refreshed.response.status) ? clearAuthCookies(response) : response;
    }

    const accessToken = refreshed.body.accessToken;
    const nextRefreshToken = refreshed.body.refreshToken;
    if (typeof accessToken !== "string" || typeof nextRefreshToken !== "string") {
      return unavailable("Invalid refresh response");
    }

    const me = await fetchUser(accessToken);
    if (!me.response.ok || !me.body) {
      if (me.response.status >= 500) return unavailable();
      const response = NextResponse.json({
        user: null,
        accessToken: null,
        refreshToken: null,
        error: "User not found",
      }, { status: me.response.status || 401 });
      return [401, 403, 404].includes(me.response.status) ? clearAuthCookies(response) : response;
    }

    const response = NextResponse.json({
      user: me.body,
      accessToken,
      refreshToken: nextRefreshToken,
    });
    return attachAuthCookies(response, { accessToken, refreshToken: nextRefreshToken });
  } catch {
    // A temporary backend/network problem must not erase valid browser cookies.
    return unavailable();
  }
}

export async function DELETE(req: NextRequest) {
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${BACKEND}/api/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    }).catch(() => undefined);
  }
  const response = NextResponse.json({ ok: true });
  return clearAuthCookies(response);
}
