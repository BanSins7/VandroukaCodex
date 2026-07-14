const SENSITIVE_KEY = /(?:pass(?:word)?|token|secret|authorization|cookie|email|phone|message|chat|content|address|payment|card|billing|reset|code)/i;
const SENSITIVE_QUERY_KEY = /(?:token|code|access_token|refresh_token|session|password|email|payment)/i;

export function safePathname(input: string): string {
  try { return new URL(input, window.location.origin).pathname || "/"; } catch { return "/"; }
}
export function safeUrl(input: unknown): unknown {
  if (typeof input !== "string") return input;
  try {
    const url = new URL(input, window.location.origin);
    for (const key of [...url.searchParams.keys()]) if (SENSITIVE_QUERY_KEY.test(key)) url.searchParams.delete(key);
    url.hash = "";
    return url.toString();
  } catch { return input; }
}
export function sanitizeAnalyticsProperties(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).flatMap(([key, raw]) => {
    if (SENSITIVE_KEY.test(key)) return [];
    if (key.includes("url")) return [[key, safeUrl(raw)]];
    if (Array.isArray(raw)) return [[key, raw.slice(0, 20)]];
    if (raw && typeof raw === "object") return [[key, sanitizeAnalyticsProperties(raw as Record<string, unknown>)]];
    return [[key, raw]];
  }));
}
export function firstTouchSource(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try { return new URL(window.location.href).searchParams.get("utm_source") ?? undefined; } catch { return undefined; }
}
