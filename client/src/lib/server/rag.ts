import "server-only";
import {
  TOURISM_KNOWLEDGE,
  type TourismKnowledgeDocument,
} from "@/data/tourismKnowledge";

const STOP_WORDS = new Set([
  "беларусь", "беларуси", "маршрут", "маршрута", "поездка", "поездки",
  "построй", "составь", "покажи", "хочу", "можно", "нужно", "куда", "какой",
  "travel", "route", "trip", "show", "build", "please", "from", "with",
]);

export interface RetrievedKnowledge extends TourismKnowledgeDocument {
  score: number;
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .match(/[\p{L}\p{N}]{3,}/gu) ?? [];
}

export function retrieveTourismKnowledge(query: string, limit = 6): RetrievedKnowledge[] {
  const queryTokens = tokens(query).filter((token) => !STOP_WORDS.has(token));
  if (queryTokens.length === 0) return [];
  const uniqueQuery = new Set(queryTokens);

  return TOURISM_KNOWLEDGE.map((document) => {
    const title = tokens(document.title);
    const tags = tokens(document.tags.join(" "));
    const content = tokens(document.content);
    let score = 0;

    uniqueQuery.forEach((token) => {
      score += title.filter((candidate) => candidate.includes(token) || token.includes(candidate)).length * 6;
      score += tags.filter((candidate) => candidate.includes(token) || token.includes(candidate)).length * 4;
      score += content.filter((candidate) => candidate.includes(token) || token.includes(candidate)).length;
    });

    if (query.toLowerCase().includes(document.title.toLowerCase())) score += 12;
    return { ...document, score };
  })
    .filter((document) => document.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function formatRagContext(documents: RetrievedKnowledge[]): string {
  if (documents.length === 0) return "Подходящих материалов в локальной базе знаний не найдено.";

  return documents
    .map((document, index) =>
      `[${index + 1}] ${document.title}\n${document.content}\nИсточник: ${document.source}`
    )
    .join("\n\n");
}

export function ragSources(documents: RetrievedKnowledge[]) {
  return documents.map(({ title, source }) => ({ title, url: source }));
}
