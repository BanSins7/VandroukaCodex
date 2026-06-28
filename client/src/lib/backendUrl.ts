/** Default backend for local dev — local Express server in /server. */
export const LOCAL_BACKEND_ORIGIN = "http://localhost:4000";

/** Legacy VPS — opt-in via BACKEND_URL=http://87.232.65.200 */
export const REMOTE_BACKEND_ORIGIN = "http://87.232.65.200";

/** Same-origin proxy path (see next.config.ts rewrites). */
export const LOCAL_API_PROXY = "/remote-api";

export const REMOTE_WS_URL = "ws://87.232.65.200/ws";

export function getBackendOrigin(): string {
  return (process.env.BACKEND_URL ?? LOCAL_BACKEND_ORIGIN).replace(/\/$/, "");
}

export function getBackendApiUrl(): string {
  return `${getBackendOrigin()}/api`;
}

/**
 * API base for browser + SSR.
 * Local dev: always /remote-api (Next.js proxies to VPS).
 * Production: same-origin /api behind nginx.
 */
export function getPublicApiBase(): string {
  if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${origin}${LOCAL_API_PROXY}`;
    }
    return `${origin}/api`;
  }
  return getBackendApiUrl();
}

export function getPublicWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_URL) return process.env.NEXT_PUBLIC_WS_URL;
  if (typeof window !== "undefined") {
    const { hostname, host, protocol } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol === "https:" ? "wss" : "ws"}://localhost:4000/ws`;
    }
    return `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`;
  }
  return "ws://localhost:4000/ws";
}
