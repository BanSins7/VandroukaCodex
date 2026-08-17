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
let authRejectionNotified = false;
let authRejectedHandler: (() => void) | null = null;

type RefreshResult =
  | { status: "refreshed" }
  | { status: "missing" | "superseded" }
  | { status: "rejected"; error: ApiError }
  | { status: "unavailable"; error: ApiError };

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("vandrouka.refreshToken");
}
function setTokens(access: string, refresh: string) {
  tokenGeneration += 1;
  accessToken = access;
  authRejectionNotified = false;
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

export function setAuthRejectedHandler(handler: (() => void) | null): void {
  authRejectedHandler = handler;
}

function notifyAuthRejected(): void {
  if (authRejectionNotified) return;
  authRejectionNotified = true;
  authRejectedHandler?.();
}

// ── Refresh logic ─────────────────────────────────────────────────────────────

let refreshPromise: Promise<RefreshResult> | null = null;

async function tryRefresh(): Promise<RefreshResult> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const rt = getRefreshToken();
    if (!rt) return { status: "missing" };
    const generationAtStart = tokenGeneration;
    const url = `${getApiBase()}/auth/refresh`;
    try {
      const res = await fetchWithNetworkRetry(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: rt }),
        },
        1,
        REQUEST_TIMEOUT_MS,
      );
      // Another login/logout or browser tab replaced the token while this
      // request was in flight. Its result must not clear or overwrite that session.
      if (generationAtStart !== tokenGeneration || getRefreshToken() !== rt) {
        return { status: "superseded" };
      }
      if (!res.ok) {
        const error = await responseApiError(res, url);
        if (res.status === 401 || res.status === 403) {
          clearTokens();
          return { status: "rejected", error };
        }
        return { status: "unavailable", error };
      }
      const data = await res.json().catch(() => null);
      if (
        !data ||
        typeof data.accessToken !== "string" ||
        typeof data.refreshToken !== "string"
      ) {
        return {
          status: "unavailable",
          error: new ApiError(502, "Сервер вернул некорректный ответ при восстановлении сессии."),
        };
      }
      setTokens(data.accessToken, data.refreshToken);
      return { status: "refreshed" };
    } catch (error) {
      return { status: "unavailable", error: makeNetworkError(error, url) };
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
      : "Сервис BELTRIP временно недоступен. Проверьте подключение к интернету и попробуйте снова.",
    { reason, url },
  );
}

async function responseApiError(res: Response, url?: string): Promise<ApiError> {
  const raw = await res.text();
  let body: { error?: string; message?: string } = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    body = {};
  }
  const fallback =
    res.status === 502
      ? "Сервис BELTRIP временно недоступен. Попробуйте ещё раз через несколько секунд."
      : res.status >= 500
        ? "Не удалось выполнить запрос. Попробуйте ещё раз через несколько секунд."
        : res.statusText || "Request failed";
  return new ApiError(res.status, body.error ?? body.message ?? fallback, {
    ...body,
    ...(url ? { url } : {}),
  });
}

export async function apiFetch<T = any>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const { skipAuth, retry, timeoutMs, ...fetchOptions } = options;

  // On a cold page load Zustand can hydrate before the module-scoped access
  // token is restored. Join the single refresh request before sending several
  // guaranteed-to-fail protected requests without Authorization.
  if (!skipAuth && !accessToken && getRefreshToken()) {
    const refresh = await tryRefresh();
    if (refresh.status === "rejected") {
      notifyAuthRejected();
      throw refresh.error;
    } else if (refresh.status === "unavailable") {
      throw refresh.error;
    }
  }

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
    const refresh = await tryRefresh();
    if (refresh.status === "unavailable") {
      throw refresh.error;
    }
    if (refresh.status === "rejected" || refresh.status === "missing") {
      notifyAuthRejected();
    }
    if (
      (refresh.status === "refreshed" || refresh.status === "superseded") &&
      accessToken
    ) {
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
      if (res.status === 401) {
        clearTokens();
        notifyAuthRejected();
      }
    }
  }

  if (!res.ok) {
    throw await responseApiError(res, url);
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
  const result = await tryRefresh();
  return result.status === "refreshed";
}
