const OFFICIAL_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1/";
const LOCAL_QA_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function openRouterEndpoint(path: "chat/completions" | "embeddings"): string {
  const qaBaseUrl = process.env.APP_ENV === "qa"
    ? process.env.OPENROUTER_BASE_URL?.trim()
    : "";
  if (!qaBaseUrl) return new URL(path, OFFICIAL_OPENROUTER_BASE_URL).toString();
  const base = new URL(qaBaseUrl.endsWith("/") ? qaBaseUrl : `${qaBaseUrl}/`);
  if (base.protocol !== "http:" || !LOCAL_QA_HOSTS.has(base.hostname.toLowerCase())) {
    throw new Error("QA OpenRouter override must use loopback HTTP");
  }
  return new URL(path, base).toString();
}
