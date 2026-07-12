/**
 * Centralized HTTP client for Vandrouka backend.
 * Handles JWT access/refresh token rotation automatically.
 */

import { getPublicApiBase } from "./backendUrl";

function getApiBase(): string {
  return getPublicApiBase();
}

const REQUEST_TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [350, 900];

// ── Token storage (in-memory + localStorage) ──────────────────────────────────

let accessToken: string | null = null;
let tokenGeneration = 0;

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("vandrouka.refreshToken");
}
function setTokens(access: string, refresh: string) {
  tokenGeneration += 1;
  accessToken = access;
  if (typeof window !== "undefined") {
    localStorage.setItem("vandrouka.refreshToken", refresh);
  }
}

function clearTokens() {
  tokenGeneration += 1;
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
    const generationAtStart = tokenGeneration;
    try {
      const res = await fetchWithNetworkRetry(
        `${getApiBase()}/auth/refresh`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: rt }),
        },
        1,
        REQUEST_TIMEOUT_MS,
      );
      if (!res.ok) {
        clearTokens();
        return false;
      }
      const data = await res.json();
      // Logout or another login happened while refresh was in flight.
      if (generationAtStart !== tokenGeneration) return false;
      setTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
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
  retry?: boolean | number;
  timeoutMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function isSafeMethod(method?: string): boolean {
  const normalized = (method ?? "GET").toUpperCase();
  return normalized === "GET" || normalized === "HEAD";
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

async function fetchWithNetworkRetry(
  url: string,
  options: RequestInit,
  retryCount: number,
  timeoutMs: number,
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    try {
      return await fetchWithTimeout(url, options, timeoutMs);
    } catch (error) {
      lastError = error;
      if (attempt >= retryCount) break;
      await sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)] ?? 900);
    }
  }

  throw lastError;
}

function resolveRetryCount(options: ApiOptions): number {
  if (typeof options.retry === "number") return Math.max(0, options.retry);
  if (options.retry === true) return RETRY_DELAYS_MS.length;
  if (options.retry === false) return 0;
  return isSafeMethod(options.method) ? RETRY_DELAYS_MS.length : 0;
}

function makeNetworkError(error: unknown, url: string): ApiError {
  const reason = isAbortError(error) ? "timeout" : "network";
  return new ApiError(
    0,
    reason === "timeout"
      ? "Сервер отвечает слишком долго. Попробуйте еще раз через несколько секунд."
      : "Не удалось подключиться к серверу. Проверьте, что backend запущен, и попробуйте снова.",
    { reason, url },
  );
}

export async function apiFetch<T = any>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { skipAuth, retry, timeoutMs, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOptions.headers as Record<string, string>),
  };

  if (!skipAuth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const base = getApiBase();
  const url = `${base}${path}`;
  const retryCount = resolveRetryCount({ ...options, retry });

  let res: Response;
  try {
    res = await fetchWithNetworkRetry(
      url,
      { ...fetchOptions, headers },
      retryCount,
      timeoutMs ?? REQUEST_TIMEOUT_MS,
    );
  } catch (error) {
    throw makeNetworkError(error, url);
  }

  // Token expired — try refresh once
  if (res.status === 401 && !skipAuth) {
    const refreshed = await tryRefresh();
    if (refreshed && accessToken) {
      headers["Authorization"] = `Bearer ${accessToken}`;
      try {
        res = await fetchWithNetworkRetry(
          `${base}${path}`,
          { ...fetchOptions, headers },
          retryCount,
          timeoutMs ?? REQUEST_TIMEOUT_MS,
        );
      } catch (error) {
        throw makeNetworkError(error, `${base}${path}`);
      }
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
