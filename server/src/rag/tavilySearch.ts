import type { WebSnippet } from "./webSearch.js";

const TAVILY_URL = "https://api.tavily.com/search";

interface TavilyResult {
  title: string;
  content: string;
  url: string;
  score?: number;
  raw_content?: string;
}

interface TavilyResponse {
  results?: TavilyResult[];
  answer?: string;
}

export function isTavilyConfigured(): boolean {
  return Boolean(process.env.TAVILY_API_KEY?.trim());
}

/**
 * Tavily search — returns Belarus-scoped results suitable for POI enrichment.
 * Falls back gracefully on missing key or API error.
 */
export async function tavilySearch(query: string): Promise<WebSnippet[]> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return [];

  const trimmed = query.trim();
  if (!trimmed) return [];

  const enriched = /\bbelarus|беларус/i.test(trimmed) ? trimmed : `${trimmed} Belarus`;

  try {
    const res = await fetch(TAVILY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: enriched,
        search_depth: "basic",
        max_results: 6,
        include_answer: false,
        include_raw_content: false,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      console.warn("[rag] Tavily error:", res.status, (await res.text()).slice(0, 200));
      return [];
    }

    const data = (await res.json()) as TavilyResponse;
    const results = data.results ?? [];
    return results
      .filter((r) => r.title && r.content)
      .slice(0, 6)
      .map((r) => ({
        title: r.title,
        content: r.content.slice(0, 1500),
        url: r.url,
        source: "duckduckgo" as const,
      }));
  } catch (err) {
    console.warn("[rag] Tavily fetch failed:", err);
    return [];
  }
}
