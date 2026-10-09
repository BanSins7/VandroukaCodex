import type { AlesyaLanguage } from "@/lib/alesyaLocalization";

/** Only persisted route_stops can be considered for removal. RAG, similar names
 * from the same city, chat history and browser-provided trip summaries are NOT
 * route membership evidence. */
export interface VerifiedTripStop {
  id: string;
  name: string;
  day: number;
  time: string | null;
}

type Reason = "busy_day" | "lower_priority" | "time_check" | "detour_check";
const REASONS: ReadonlySet<string> = new Set<Reason>([
  "busy_day", "lower_priority", "time_check", "detour_check",
]);

/** Deliberately recognize route simplification, not general place discovery. */
export function isRouteReductionRequest(message: string): boolean {
  return /(?:оптимиз\w*|оптимальн\w*|улучш\w*|сократ\w*|разгруз\w*|упрост\w*|лишн\w*|убрат\w*|убер\w*|удал\w*|исключ\w*|выкин\w*|перегруж\w*|оптыміз\w*|скарац\w*|прыбра\w*|выдал\w*|simplif\w*|optimiz\w*|optimis\w*|shorten\w*|cut\s+(?:down|stops)|remove\w*|drop\s+(?:a\s+)?stop|删减|删除|优化|精简)/iu.test(message)
    && /(?:маршрут|поездк|точк|останов|мест|день|дней|дня|расписан|план|пут\w*|route|trip|itinerar\w*|stops?|schedule|路线|行程|站点)/iu.test(message);
}

export function verifiedTripStops(value: unknown): VerifiedTripStop[] {
  if (!Array.isArray(value)) return [];
  const result: VerifiedTripStop[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!id || id.length > 128 || !name || name.length > 250 || seen.has(id)) continue;
    const day = typeof item.day === "number" && Number.isInteger(item.day) && item.day >= 1 && item.day <= 365
      ? item.day : 0;
    const time = typeof item.time === "string" && /^\d{2}:\d{2}/.test(item.time)
      ? item.time.slice(0, 5) : null;
    result.push({ id, name, day, time });
    seen.add(id);
  }
  return result;
}

export interface RouteReductionCandidate {
  stop: VerifiedTripStop;
  reason: Reason;
}

/** No free-form generated stop labels or reasons ever reach the user. */
export function parseVerifiedReduction(
  rawAnswer: string,
  stops: readonly VerifiedTripStop[]
): RouteReductionCandidate[] | null {
  const json = rawAnswer.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let obj: unknown;
  try { obj = JSON.parse(json); } catch { return null; }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const rawCandidates = (obj as { candidates?: unknown }).candidates;
  if (!Array.isArray(rawCandidates) || rawCandidates.length > 3) return null;
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  const unique = new Set<string>();
  const candidates: RouteReductionCandidate[] = [];
  for (const item of rawCandidates) {
    if (!item || typeof item !== "object") return null;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.stopId !== "string" || typeof candidate.reason !== "string" || !REASONS.has(candidate.reason)) return null;
    const stop = byId.get(candidate.stopId);
    if (!stop || unique.has(stop.id)) return null; // Fail closed on invented/deleted stop IDs.
    unique.add(stop.id);
    candidates.push({ stop, reason: candidate.reason as Reason });
  }
  return candidates;
}

const TEXT: Record<AlesyaLanguage, {
  empty: string; noData: string; intro: (count: number) => string;
  reasons: Record<Reason, string>; day: (n: number) => string; outro: string;
}> = {
  ru: {
    empty: "Не могу надёжно предложить конкретное место для исключения: мне не удалось подтвердить полный актуальный список остановок поездки. Маршрут не изменён.",
    noData: "По сохранённому маршруту не вижу оснований уверенно рекомендовать удаление конкретной остановки. Можно проверить загрузку каждого дня и время переездов. Маршрут не изменён.",
    intro: (count) => `Проверила ${count} сохранённых остановок поездки. Для сокращения маршрута можно рассмотреть:`,
    reasons: {
      busy_day: "если хотите разгрузить этот день",
      lower_priority: "если эта остановка менее важна для вас, чем остальные",
      time_check: "если после проверки расписания не хватает времени на посещение",
      detour_check: "если проверка дороги на карте покажет неудобный объезд",
    },
    day: (day) => ` (день ${day})`,
    outro: "Это варианты для обсуждения, а не автоматически внесённые изменения. Ни одна точка не удалена.",
  },
  be: {
    empty: "Не магу надзейна прапанаваць канкрэтнае месца для выключэння: не атрымалася пацвердзіць поўны актуальны спіс прыпынкаў. Маршрут не зменены.",
    noData: "Па захаваным маршруце няма дастатковых падстаў раіць выдаліць канкрэтны прыпынак. Праверце нагрузку па днях і час пераездаў. Маршрут не зменены.",
    intro: (count) => `Праверыла ${count} захаваных прыпынкаў паездкі. Можна разгледзець:`,
    reasons: {
      busy_day: "калі хочаце разгрузіць гэты дзень",
      lower_priority: "калі гэты прыпынак менш важны за астатнія",
      time_check: "калі пасля праверкі раскладу не хапае часу",
      detour_check: "калі праверка маршруту на карце пакажа нязручны аб'езд",
    },
    day: (day) => ` (дзень ${day})`,
    outro: "Гэта толькі прапановы. Ніводны прыпынак не выдалены.",
  },
  en: {
    empty: "I can't reliably suggest a stop to remove because I couldn't confirm the complete current list of trip stops. Your route has not been changed.",
    noData: "I can't confidently identify a stop to remove from the saved itinerary. Consider checking each day's load and travel times. Your route has not been changed.",
    intro: (count) => `I checked ${count} saved trip stops. Possible candidates to reconsider:`,
    reasons: {
      busy_day: "if you want a less crowded day",
      lower_priority: "if this stop is a lower personal priority",
      time_check: "if checking the schedule reveals too little visiting time",
      detour_check: "if checking the map reveals an inconvenient detour",
    },
    day: (day) => ` (day ${day})`,
    outro: "These are options to consider, not changes made to the trip. Nothing was removed.",
  },
  zh: {
    empty: "无法确认行程中完整且最新的站点清单，因此无法可靠地建议删除具体地点。行程未更改。",
    noData: "根据已保存的路线，目前无法确定应该删去哪一站。可以检查每天的安排和行车时间。行程未更改。",
    intro: (count) => `已核对行程中保存的 ${count} 个站点。可以考虑：`,
    reasons: {
      busy_day: "如果想减轻当天的行程负担",
      lower_priority: "如果这一站对你不如其他站重要",
      time_check: "如果核对日程后发现参观时间不足",
      detour_check: "如果地图路线显示需要明显绕行",
    },
    day: (day) => `（第 ${day} 天）`,
    outro: "以上仅为建议，未对行程做任何修改。",
  },
};

export function renderVerifiedRouteReduction(
  language: AlesyaLanguage,
  stops: readonly VerifiedTripStop[],
  candidates: readonly RouteReductionCandidate[] | null
): string {
  const t = TEXT[language];
  if (!stops.length || candidates === null) return t.empty;
  if (!candidates.length) return t.noData;
  return [
    t.intro(stops.length),
    ...candidates.map(({ stop, reason }) => `• «${stop.name}»${stop.day ? t.day(stop.day) : ""} — ${t.reasons[reason]}.`),
    "",
    t.outro,
  ].join("\n");
}
