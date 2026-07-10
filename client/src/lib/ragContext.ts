/**
 * Fetch RAG context from the Express backend (server-side only).
 */

export type RagContextPayload = {
  context: string;
  webUsed: boolean;
  tripContextUsed: boolean;
  ragSkipped?: boolean;
  hits: Array<{
    title: string;
    source: string;
    score: number;
    metadata?: Record<string, unknown>;
  }>;
};

export const RAG_SYSTEM_INSTRUCTIONS = `Правила использования базы знаний:
- Ниже может быть блок «Справочная база Vandrouka» и/или «Дополнительная информация из поиска» — это проверенный контекст для ответа.
- Опирайся на эти материалы в первую очередь; не выдумывай цены, часы работы и факты, если их нет в контексте.
- Если данных недостаточно — честно скажи и задай 1 уточняющий вопрос.
- Не упоминай «RAG», «базу данных» или «поиск» — говори естественно, как гид.
- Цены указывай в BYN, если в контексте не указано иное.`;

const UNSAFE_SOURCE_RE = /протест|политик|выбор|войн|новост|news|facebook|instagram|tiktok/i;

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}

export async function fetchRagContext(
  query: string,
  tripId?: string
): Promise<RagContextPayload | null> {
  const token = process.env.SERVICE_TOKEN;
  if (!token) {
    console.error(
      "[rag] SERVICE_TOKEN not set — Алеся не может искать в базе знаний и вебе. " +
        "Set SERVICE_TOKEN in client/.env (must match server)."
    );
    return { context: "", webUsed: false, tripContextUsed: false, ragSkipped: true, hits: [] };
  }

  try {
    const res = await fetch(`${backendOrigin()}/api/rag/context`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-token": token,
      },
      body: JSON.stringify({ query, tripId }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      console.warn("[rag] backend returned", res.status);
      return null;
    }

    return (await res.json()) as RagContextPayload;
  } catch (err) {
    console.warn("[rag] fetch failed:", err);
    return null;
  }
}

export async function appendRagToSystemPrompt(
  basePrompt: string,
  userMessage: string,
  tripId?: string
): Promise<string> {
  const { prompt } = await appendRagToSystemPromptWithMeta(basePrompt, userMessage, tripId);
  return prompt;
}

export interface RagPromptResult {
  prompt: string;
  webUsed: boolean;
  ragSkipped: boolean;
  sources: Array<{ title: string; url?: string }>;
}

export async function appendRagToSystemPromptWithMeta(
  basePrompt: string,
  userMessage: string,
  tripId?: string
): Promise<RagPromptResult> {
  const rag = await fetchRagContext(userMessage, tripId);
  if (!rag || rag.ragSkipped) {
    return { prompt: basePrompt, webUsed: false, ragSkipped: Boolean(rag?.ragSkipped), sources: [] };
  }
  if (!rag.context) {
    return { prompt: basePrompt, webUsed: false, ragSkipped: false, sources: [] };
  }

  const prompt = `${basePrompt}

${RAG_SYSTEM_INSTRUCTIONS}

--- База знаний (используй для ответа) ---
${rag.context}`;

  // Prefer web sources when web search ran, otherwise top hits.
  const ranked = [...(rag.hits ?? [])].sort((a, b) => {
    const aWeb = a.source === "web_cache" ? 1 : 0;
    const bWeb = b.source === "web_cache" ? 1 : 0;
    if (rag.webUsed && aWeb !== bWeb) return bWeb - aWeb;
    return (b.score ?? 0) - (a.score ?? 0);
  });

  const seen = new Set<string>();
  const sources: Array<{ title: string; url?: string }> = [];
  for (const hit of ranked) {
    if (!hit.title) continue;
    const url = (hit.metadata?.url as string | undefined) ?? undefined;
    if (UNSAFE_SOURCE_RE.test(`${hit.title} ${url ?? ""}`)) continue;
    const key = hit.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ title: hit.title, url });
    if (sources.length >= 3) break;
  }

  return { prompt, webUsed: Boolean(rag.webUsed), ragSkipped: false, sources };
}
