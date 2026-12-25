import { getOptionalEnv } from "./env";

export const LOCAL_BACKEND_ORIGIN = "http://localhost:4000";
export const REMOTE_BACKEND_ORIGIN = "http://87.232.65.200";
export const LOCAL_API_PROXY = "/remote-api";
export const REMOTE_WS_URL = "ws://87.232.65.200/ws";

export function getBackendOrigin(): string {
  return (getOptionalEnv("BACKEND_URL") ?? LOCAL_BACKEND_ORIGIN).replace(/\/$/, "");
}

export function getBackendApiUrl(): string {
  return `${getBackendOrigin()}/api`;
}

export function getPublicApiBase(): string {
  // NEXT_PUBLIC_* must be referenced statically so Next.js can inline the
  // value into the browser bundle. On the VPS, /api belongs to Auth.js;
  // the Express backend is exposed through /remote-api.
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, "");

  if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;

    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${origin}${LOCAL_API_PROXY}`;
    }

    const browserApiBase =
      !configured || configured === "/api" ? LOCAL_API_PROXY : configured;

    if (browserApiBase.startsWith("/")) {
      return `${origin}${browserApiBase}`;
    }

    return browserApiBase;
  }

  if (configured?.startsWith("http")) {
    return configured.endsWith("/api") ? configured : `${configured}/api`;
  }

  return getBackendApiUrl();
}

export function getPublicWsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (typeof window !== "undefined") {
    const { hostname, host, protocol } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      // A local or QA server may listen on another port.
      if (configured && /^wss?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(configured)) return configured;
      return `${protocol === "https:" ? "wss" : "ws"}://localhost:4000/ws`;
    }
    return `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`;
  }

  if (configured) return configured;

  return "ws://localhost:4000/ws";
}
