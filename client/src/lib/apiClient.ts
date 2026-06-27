/**
 * Centralized HTTP client for Vandrouka backend.
 * Handles JWT access/refresh token rotation automatically.
 */

import { getPublicApiBase } from "./backendUrl";
import { getPublicWsUrl } from "../lib/backendUrl";

function getApiBase(): string {
  return getPublicApiBase();
}

// ── Token storage (in-memory + localStorage) ──────────────────────────────────

let accessToken: string | null = null;

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("vandrouka.refreshToken");
}
function setTokens(access: string, refresh: string) {
  accessToken = access;
  if (typeof window !== "undefined") {
    localStorage.setItem("vandrouka.refreshToken", refresh);
  }
}

function clearTokens() {
  accessToken = null;
  if (typeof window !== "undefined") {
    localStorage.removeItem("vandrouka.refreshToken");
  }
}

export function setAccessToken(token: string) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

// ── Refresh logic ─────────────────────────────────────────────────────────────

let refreshPromise: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const rt = getRefreshToken();
    if (!rt) return false;
    try {
      const res = await fetch(`${getApiBase()}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) {
        clearTokens();
        return false;
      }
      const data = await res.json();
      setTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      clearTokens();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ── Core fetch wrapper ────────────────────────────────────────────────────────

interface ApiOptions extends RequestInit {
  skipAuth?: boolean;
}

export async function apiFetch<T = any>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { skipAuth, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOptions.headers as Record<string, string>),
  };

  if (!skipAuth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const base = getApiBase();
  const url = `${base}${path}`;

  let res: Response;
  try {
    res = await fetch(url, { ...fetchOptions, headers });
  } catch {
    throw new ApiError(
      0,
      "Не удалось подключиться к серверу. Проверьте интернет и перезагрузите страницу."
    );
  }

  // Token expired — try refresh once
  if (res.status === 401 && !skipAuth) {
    const refreshed = await tryRefresh();
    if (refreshed && accessToken) {
      headers["Authorization"] = `Bearer ${accessToken}`;
      res = await fetch(`${base}${path}`, { ...fetchOptions, headers });
    }
  }

  if (!res.ok) {
    const raw = await res.text();
    let body: { error?: string; message?: string } = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }
    const fallback =
      res.status === 502
        ? "Сервер Vandrouka недоступен. Запустите backend: cd server && npm run dev"
        : res.status >= 500
          ? "Ошибка сервера. Попробуйте позже или перезапустите backend."
          : res.statusText || "Request failed";
    throw new ApiError(res.status, body.error ?? body.message ?? fallback, body);
  }

  // 204 No Content
  if (res.status === 204) return undefined as T;

  return res.json() as Promise<T>;
}

// ── Convenience methods ───────────────────────────────────────────────────────

export const api = {
  get: <T>(path: string, opts?: ApiOptions) =>
    apiFetch<T>(path, { method: "GET", ...opts }),

  post: <T>(path: string, body?: unknown, opts?: ApiOptions) =>
    apiFetch<T>(path, {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...opts,
    }),

  patch: <T>(path: string, body?: unknown, opts?: ApiOptions) =>
    apiFetch<T>(path, {
      method: "PATCH",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...opts,
    }),

  put: <T>(path: string, body?: unknown, opts?: ApiOptions) =>
    apiFetch<T>(path, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...opts,
    }),

  delete: <T>(path: string, opts?: ApiOptions) =>
    apiFetch<T>(path, { method: "DELETE", ...opts }),
};

// ── Error class ───────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: any
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ── Token init (call on app start) ───────────────────────────────────────────

export function initTokens(access: string, refresh: string) {
  setTokens(access, refresh);
}

export { clearTokens, setTokens };

// Экспортируем для использования в authStore при инициализации
export { getRefreshToken };
export async function tryRefreshTokens(): Promise<boolean> {
  return tryRefresh();
}
