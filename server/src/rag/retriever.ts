import { cacheWebChunk } from "./indexer.js";
import { bestScore, searchKnowledge } from "./search.js";
import { fetchTripContext } from "./tripContext.js";
import type { RagContextResult, RagHit } from "./types.js";
import { miniWebSearch } from "./webSearch.js";

const WEB_SCORE_THRESHOLD = Number(process.env.RAG_WEB_THRESHOLD ?? 0.28);

function formatHits(hits: RagHit[], label: string): string {
  if (!hits.length) return "";
  const blocks = hits.map(
    (h, i) =>
      `[${label} ${i + 1}] ${h.title}\n${h.content}${h.metadata?.url ? `\nИсточник: ${h.metadata.url}` : ""}`
  );
  return blocks.join("\n\n");
}

function shouldWebSearch(hits: RagHit[], query: string): boolean {
  if (bestScore(hits) >= WEB_SCORE_THRESHOLD) return false;
  const q = query.toLowerCase();
  // Skip web for pure greetings / smalltalk
  if (/^(привет|здравств|добрый|спасибо|ок|да|нет)\b/.test(q)) return false;
  // Trigger for factual / place / how-much questions
  return (
    q.length >= 8 ||
    /(где|когда|сколько|как|что|какой|стоит|цена|билет|работает|часы|адрес|как доехать)/.test(q)
  );
}

export async function retrieveRagContext(
  query: string,
  options?: { tripId?: string }
): Promise<RagContextResult> {
  const hits = await searchKnowledge(query);
  let webUsed = false;
  let allHits = [...hits];

  if (shouldWebSearch(hits, query)) {
    const webSnippets = await miniWebSearch(query);
    if (webSnippets.length) {
      webUsed = true;
      const webHits: RagHit[] = webSnippets.map((s, i) => ({
        id: `web-live:${i}`,
        source: "web_cache",
        title: s.title,
        content: s.content,
        score: 0.45 - i * 0.05,
        metadata: { url: s.url, webSource: s.source },
      }));
      allHits = [...webHits, ...allHits].slice(0, 8);

      // Cache for future queries (async, non-blocking)
      void Promise.all(
        webSnippets.map((s) => cacheWebChunk(query, s.title, s.content, s.url))
      ).catch(() => undefined);
    }
  }

  const tripBlock = options?.tripId ? await fetchTripContext(options.tripId) : null;

  const sections: string[] = [];

  if (tripBlock) {
    sections.push(`=== Контекст текущей поездки ===\n${tripBlock}`);
  }

  const kbBlock = formatHits(allHits.filter((h) => h.source !== "web_cache"), "База знаний");
  if (kbBlock) {
    sections.push(`=== Справочная база Vandrouka ===\n${kbBlock}`);
  }

  const webBlock = formatHits(allHits.filter((h) => h.source === "web_cache"), "Поиск");
  if (webBlock) {
    sections.push(`=== Дополнительная информация из поиска ===\n${webBlock}`);
  }

  const context =
    sections.length > 0
      ? sections.join("\n\n")
      : "Релевантных материалов в базе не найдено. Отвечай из общих знаний о Беларуси и уточняй детали у пользователя.";

  return {
    context,
    hits: allHits,
    webUsed,
    tripContextUsed: Boolean(tripBlock),
  };
}

export const RAG_SYSTEM_INSTRUCTIONS = `Правила использования базы знаний:
- Ниже может быть блок «Справочная база Vandrouka» и/или «Дополнительная информация из поиска» — это проверенный контекст для ответа.
- Опирайся на эти материалы в первую очередь; не выдумывай цены, часы работы и факты, если их нет в контексте.
- Если данных недостаточно — честно скажи и задай 1 уточняющий вопрос.
- Не упоминай «RAG», «базу данных» или «поиск» — говори естественно, как гид.
- Цены указывай в BYN, если в контексте не указано иное.`;
