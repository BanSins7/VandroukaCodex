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
  const configured = getOptionalEnv("NEXT_PUBLIC_API_URL")?.replace(/\/$/, "");
  if (typeof window !== "undefined") {
    const { hostname, origin } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${origin}${LOCAL_API_PROXY}`;
    }
    if (configured?.startsWith("/")) {
      return `${origin}${configured}`;
    }
    return `${origin}/api`;
  }

  if (configured?.startsWith("http")) {
    return configured.endsWith("/api") ? configured : `${configured}/api`;
  }

  return getBackendApiUrl();
}

export function getPublicWsUrl(): string {
  const configured = getOptionalEnv("NEXT_PUBLIC_WS_URL");
  if (typeof window !== "undefined") {
    const { hostname, host, protocol } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol === "https:" ? "wss" : "ws"}://localhost:4000/ws`;
    }
    return `${protocol === "https:" ? "wss" : "ws"}://${host}/ws`;
  }

  if (configured) return configured;

  return "ws://localhost:4000/ws";
}
