export type WebSnippet = {
  title: string;
  content: string;
  url?: string;
  source: "wikipedia" | "wikivoyage" | "duckduckgo";
};

async function searchWikipediaLang(lang: "ru" | "be", query: string): Promise<WebSnippet[]> {
  const searchParams = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: "3",
    format: "json",
    origin: "*",
  });

  const searchRes = await fetch(`https://${lang}.wikipedia.org/w/api.php?${searchParams}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!searchRes.ok) return [];

  const searchData = (await searchRes.json()) as {
    query?: { search?: Array<{ title: string }> };
  };
  const titles = searchData.query?.search?.map((s) => s.title) ?? [];
  const snippets: WebSnippet[] = [];

  for (const title of titles.slice(0, 2)) {
    try {
      const summaryRes = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!summaryRes.ok) continue;
      const summary = (await summaryRes.json()) as {
        title?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      if (!summary.extract) continue;
      snippets.push({
        title: summary.title ?? title,
        content: summary.extract.slice(0, 1200),
        url: summary.content_urls?.desktop?.page,
        source: "wikipedia",
      });
    } catch {
      // skip failed summary
    }
  }

  return snippets;
}

async function searchWikivoyage(query: string): Promise<WebSnippet[]> {
  const searchParams = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: "2",
    format: "json",
    origin: "*",
  });

  const searchRes = await fetch(`https://ru.wikivoyage.org/w/api.php?${searchParams}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!searchRes.ok) return [];

  const searchData = (await searchRes.json()) as {
    query?: { search?: Array<{ title: string }> };
  };
  const titles = searchData.query?.search?.map((s) => s.title) ?? [];
  const snippets: WebSnippet[] = [];

  for (const title of titles.slice(0, 2)) {
    try {
      const summaryRes = await fetch(
        `https://ru.wikivoyage.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!summaryRes.ok) continue;
      const summary = (await summaryRes.json()) as {
        title?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      if (!summary.extract) continue;
      snippets.push({
        title: summary.title ?? title,
        content: summary.extract.slice(0, 1200),
        url: summary.content_urls?.desktop?.page,
        source: "wikivoyage",
      });
    } catch {
      // skip
    }
  }

  return snippets;
}

async function searchDuckDuckGoInstant(query: string): Promise<WebSnippet[]> {
  const params = new URLSearchParams({
    q: query,
    format: "json",
    no_redirect: "1",
    no_html: "1",
  });

  const res = await fetch(`https://api.duckduckgo.com/?${params}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    Abstract?: string;
    AbstractText?: string;
    Heading?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string } | { Topics?: Array<{ Text?: string; FirstURL?: string }> }>;
  };

  const snippets: WebSnippet[] = [];

  const abstract = data.AbstractText || data.Abstract;
  if (abstract) {
    snippets.push({
      title: data.Heading || query,
      content: abstract.slice(0, 1200),
      url: data.AbstractURL,
      source: "duckduckgo",
    });
  }

  const flatTopics: Array<{ Text?: string; FirstURL?: string }> = [];
  for (const topic of data.RelatedTopics ?? []) {
    if ("Topics" in topic && Array.isArray(topic.Topics)) {
      flatTopics.push(...topic.Topics);
    } else if ("Text" in topic || "FirstURL" in topic) {
      flatTopics.push(topic as { Text?: string; FirstURL?: string });
    }
  }

  for (const topic of flatTopics.slice(0, 3)) {
    if (!topic.Text) continue;
    const content = topic.Text.slice(0, 800);
    // Extract structured pricing info if present
    snippets.push({
      title: topic.Text.split(" - ")[0] ?? topic.Text,
      content,
      url: topic.FirstURL,
      source: "duckduckgo",
    });
  }

  return snippets;
}

async function searchDuckDuckGoHtml(query: string): Promise<WebSnippet[]> {
  try {
    const params = new URLSearchParams({ q: query, kl: "ru-ru" });
    const res = await fetch(`https://html.duckduckgo.com/html/?${params}`, {
      signal: AbortSignal.timeout(10000),
      headers: {
        "User-Agent": "VandroukaRAG/1.0 (+https://vandrouka.by)",
        Accept: "text/html",
      },
    });
    if (!res.ok) return [];

    const html = await res.text();
    const snippets: WebSnippet[] = [];

    // Improved regex — captures both result__a and result__snippet
    const blockRegex =
      /<div[^>]*class="[^"]*result[^"]*"[^>]*>\s*<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>[\s\S]*?<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && snippets.length < 4) {
      const url = match[1]?.replace(/&amp;/g, "&").replace(/\/\/duckduckgo.com\/l\/\?uddg=/, "");
      const title = match[2]?.replace(/<[^>]+>/g, "").trim();
      const content = match[3]?.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
      if (!title || !content) continue;
      snippets.push({
        title,
        content: content.slice(0, 800),
        url: url?.startsWith("http") ? url : undefined,
        source: "duckduckgo",
      });
    }

    // Fallback with simpler pattern if blockRegex found nothing
    if (!snippets.length) {
      const linkRegex = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([^<]+)<\/a>/gi;
      const snippetRegex = /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

      const links: Array<{ url: string; title: string }> = [];
      let linkMatch: RegExpExecArray | null;
      while ((linkMatch = linkRegex.exec(html)) !== null) {
        const url = linkMatch[1]?.replace(/&amp;/g, "&");
        const title = linkMatch[2]?.replace(/<[^>]+>/g, "").trim();
        if (title && url) links.push({ url, title });
      }

      const snippetTexts: string[] = [];
      let snippetMatch: RegExpExecArray | null;
      while ((snippetMatch = snippetRegex.exec(html)) !== null) {
        const text = snippetMatch[1]?.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
        if (text) snippetTexts.push(text);
      }

      for (let i = 0; i < Math.min(links.length, snippetTexts.length, 4); i++) {
        snippets.push({
          title: links[i].title,
          content: snippetTexts[i].slice(0, 800),
          url: links[i].url?.startsWith("http") ? links[i].url : undefined,
          source: "duckduckgo",
        });
      }
    }

    return snippets;
  } catch {
    return [];
  }
}

function mergeSnippets(snippets: WebSnippet[], limit = 5): WebSnippet[] {
  const seen = new Set<string>();
  const merged: WebSnippet[] = [];

  for (const snippet of snippets) {
    const key = snippet.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(snippet);
    if (merged.length >= limit) break;
  }

  return merged;
}

/**
 * Checks if query is about factual info that web search can answer.
 */
function shouldTransportSearch(query: string): boolean {
  return /(поезд|автобус|электричк|маршрутк|рейс|расписан|билет\s+(на|до)|как\s+доехать|как\s+добраться|расписание)/i.test(query);
}

/** Mini web search when local knowledge base is insufficient. */
export async function miniWebSearch(query: string): Promise<WebSnippet[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const enriched = `${trimmed} Беларусь`;

  // Parallel: all sources
  const [wikiRu, wikiBe, wikivoyage, ddgInstant] = await Promise.all([
    searchWikipediaLang("ru", enriched).catch(() => [] as WebSnippet[]),
    searchWikipediaLang("be", enriched).catch(() => [] as WebSnippet[]),
    searchWikivoyage(enriched).catch(() => [] as WebSnippet[]),
    searchDuckDuckGoInstant(enriched).catch(() => [] as WebSnippet[]),
  ]);

  let merged = mergeSnippets([...wikiRu, ...wikiBe, ...wikivoyage, ...ddgInstant], 6);

  if (merged.length < 2) {
    const ddgHtml = await searchDuckDuckGoHtml(enriched).catch(() => [] as WebSnippet[]);
    merged = mergeSnippets([...merged, ...ddgHtml], 6);
  }

  return merged;
}

export { shouldTransportSearch };