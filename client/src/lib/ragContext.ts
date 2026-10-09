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

export const RAG_SYSTEM_INSTRUCTIONS = `Правила использования материалов:
- Ниже могут быть подтверждённые места BELTRIP, справочные материалы и/или дополнительная актуальная информация.
- Любое НОВОЕ конкретное место, достопримечательность, ресторан или иной POI, который ты рекомендуешь посетить, должно быть подтверждено среди материалов BELTRIP. Не вводи новые именованные POI только из памяти модели или из веб-фрагмента.
- Веб-источники можно использовать для фактов и актуальных деталей об уже обсуждаемом/подтверждённом объекте.
- НИКОГДА не объясняй пользователю внутреннее ограничение словами «нет в каталоге», «нет в базе», «в нашей базе нет» и подобными. Если конкретный объект или факт подтвердить не удалось, скажи естественно: «не удалось подтвердить такую информацию» — без упоминания внутренних источников.
- Опирайся на предоставленные материалы; не выдумывай цены, часы работы, географию или факты.
- Если данных недостаточно даже после разрешённого fallback-поиска — сообщи только о нехватке подтверждённой информации. Уточняющий вопрос задавай лишь при реальной неоднозначности самого запроса.
- Не упоминай «RAG», «базу данных», «каталог», «pipeline», «retrieval» или внутреннюю механику поиска — говори естественно, как гид.
- Цены указывай в BYN, если в контексте не указано иное.`;

const UNSAFE_SOURCE_RE = /протест|политик|выбор|войн|новост|news|facebook|instagram|tiktok/i;

function backendOrigin(): string {
  return (process.env.BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
}


export interface AlesyaTripSnapshot {
  context: string;
  currentCity: string | null;
  routeStops?: Array<{ id: string; name: string; day: number; time: string | null }>;
  routeStopsComplete?: boolean;
}

export async function fetchAlesyaTripSnapshot(
  tripId: string | undefined,
  currentLocation?: { lat: number; lng: number },
  accessToken?: string
): Promise<AlesyaTripSnapshot | null> {
  if (!tripId) return null;
  const token = process.env.SERVICE_TOKEN;
  if (!token) return null;

  try {
    const res = await fetch(`${backendOrigin()}/api/rag/trip-context`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-token": token,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ tripId, currentLocation }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    return (await res.json()) as AlesyaTripSnapshot;
  } catch (err) {
    console.warn("[rag] trip snapshot fetch failed:", err);
    return null;
  }
}

export async function fetchRagContext(
  query: string,
  tripId?: string,
  options: { allowLiveTransport?: boolean; forceWebSearch?: boolean; accessToken?: string } = {}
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
        ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
      },
      body: JSON.stringify({
        query,
        tripId,
        allowLiveTransport: options.allowLiveTransport,
        forceWebSearch: options.forceWebSearch,
      }),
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
  hits: RagContextPayload["hits"];
}

export async function appendRagToSystemPromptWithMeta(
  basePrompt: string,
  userMessage: string,
  tripId?: string,
  options: { allowLiveTransport?: boolean; forceWebSearch?: boolean; accessToken?: string } = {}
): Promise<RagPromptResult> {
  const rag = await fetchRagContext(userMessage, tripId, options);
  if (!rag || rag.ragSkipped) {
    return { prompt: basePrompt, webUsed: false, ragSkipped: Boolean(rag?.ragSkipped), sources: [], hits: rag?.hits ?? [] };
  }
  if (!rag.context) {
    return { prompt: basePrompt, webUsed: false, ragSkipped: false, sources: [], hits: rag.hits ?? [] };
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

  return { prompt, webUsed: Boolean(rag.webUsed), ragSkipped: false, sources, hits: rag.hits ?? [] };
}
