export type WebSnippet = {
  title: string;
  content: string;
  url?: string;
  source: "wikipedia" | "duckduckgo";
};

async function searchWikipedia(query: string): Promise<WebSnippet[]> {
  const searchParams = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: "3",
    format: "json",
    origin: "*",
  });

  const searchRes = await fetch(`https://ru.wikipedia.org/w/api.php?${searchParams}`, {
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
        `https://ru.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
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

async function searchDuckDuckGo(query: string): Promise<WebSnippet[]> {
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

  for (const topic of flatTopics.slice(0, 2)) {
    if (!topic.Text) continue;
    snippets.push({
      title: topic.Text.split(" - ")[0] ?? topic.Text,
      content: topic.Text.slice(0, 800),
      url: topic.FirstURL,
      source: "duckduckgo",
    });
  }

  return snippets;
}

/** Mini web search when local knowledge base is insufficient. */
export async function miniWebSearch(query: string): Promise<WebSnippet[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const enriched = `${trimmed} Беларусь`;
  const [wiki, ddg] = await Promise.all([
    searchWikipedia(enriched).catch(() => [] as WebSnippet[]),
    searchDuckDuckGo(enriched).catch(() => [] as WebSnippet[]),
  ]);

  const seen = new Set<string>();
  const merged: WebSnippet[] = [];

  for (const snippet of [...wiki, ...ddg]) {
    const key = snippet.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(snippet);
    if (merged.length >= 4) break;
  }

  return merged;
}
