/**
 * Server-side transport context for RAG pipeline.
 * Light wrapper over Yandex Rasp API, usable from Express backend.
 */

export type TransportLeg = {
  from: string;
  to: string;
  mode: string;
  durationMinutes: number;
  options: Array<{
    title: string;
    number: string | null;
    departure: string | null;
    arrival: string | null;
    price: number | null;
  }>;
};

const YANDEX_RASP_URL = "https://api.rasp.yandex.net/v3.0";
const DEFAULT_TTL = 30 * 60 * 1000;

const stationCache = new Map<string, { expiresAt: number; code: string | null }>();
const transportCache = new Map<string, { expiresAt: number; value: TransportLeg | null }>();

function apiKey(): string | null {
  return process.env.YANDEX_RASP_API_KEY?.trim() || null;
}

async function yandexRequest<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const key = apiKey();
  if (!key) return null;

  const url = new URL(`${YANDEX_RASP_URL}${path}`);
  url.searchParams.set("apikey", key);
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) {
    if (v) url.searchParams.set(k, v);
  }

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function resolveStationCode(city: string): Promise<string | null> {
  const cacheKey = city.toLowerCase().trim();
  const cached = stationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.code;
  }

  const key = apiKey();
  if (!key) {
    stationCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, code: null });
    return null;
  }

  try {
    const data = await yandexRequest<{
      countries?: Array<{
        regions?: Array<{
          settlements?: Array<{
            title?: string;
            codes?: { yandex?: string; yandex_code?: string };
            stations?: Array<{
              title?: string;
              transport_type?: string;
              codes?: { yandex?: string };
            }>;
          }>;
        }>;
      }>;
    }>("/stations_list/", { lang: "ru_RU" });

    if (!data?.countries) {
      stationCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, code: null });
      return null;
    }

    const needle = cacheKey;
    for (const country of data.countries) {
      for (const region of country.regions ?? []) {
        for (const settlement of region.settlements ?? []) {
          const settlementName = (settlement.title ?? "").toLowerCase();
          if (!settlementName.includes(needle)) continue;
          const settlementCode = settlement.codes?.yandex ?? settlement.codes?.yandex_code;
          if (settlementCode) {
            stationCache.set(cacheKey, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, code: settlementCode });
            return settlementCode;
          }
          for (const station of settlement.stations ?? []) {
            const code = station.codes?.yandex;
            if (!code) continue;
            stationCache.set(cacheKey, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, code });
            return code;
          }
        }
      }
    }
  } catch {
    // ignore
  }

  stationCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, code: null });
  return null;
}

export async function fetchTransportBetween(
  from: string,
  to: string,
  date?: string,
  transportTypes = "train,bus,suburban"
): Promise<TransportLeg | null> {
  const key = apiKey();
  if (!key) return null;

  const dateStr = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
  const normalizedTypes = transportTypes.trim() || "train,bus,suburban";
  const cacheKey = `${from}|${to}|${dateStr}|${normalizedTypes}`;
  const cached = transportCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const fromCode = await resolveStationCode(from);
  const toCode = await resolveStationCode(to);
  if (!fromCode || !toCode) {
    const result: TransportLeg = { from, to, mode: "unknown", durationMinutes: 0, options: [] };
    transportCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, value: result });
    return result;
  }

  const data = await yandexRequest<{
    search?: { from?: { title?: string }; to?: { title?: string }; date?: string };
    segments?: Array<{
      thread?: {
        title?: string;
        number?: string;
        transport_type?: string;
        carrier?: { title?: string };
      };
      from?: { title?: string };
      to?: { title?: string };
      departure?: string;
      arrival?: string;
      duration?: number;
      tickets_info?: {
        places?: Array<{ price?: { whole?: number; cents?: number } }>;
      };
    }>;
  }>("/search/", {
    from: fromCode,
    to: toCode,
    date: dateStr,
    transport_types: normalizedTypes,
    transfers: "true",
  });

  if (!data?.segments?.length) {
    const result: TransportLeg = { from, to, mode: "none", durationMinutes: 0, options: [] };
    transportCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, value: result });
    return result;
  }

  const options = data.segments.slice(0, 4).map((seg) => {
    const pricePlace = seg.tickets_info?.places?.find((p) => p.price?.whole != null);
    const cents = pricePlace?.price?.cents ?? 0;
    const whole = pricePlace?.price?.whole ?? 0;
    const priceRaw = cents || whole ? Number(`${whole}.${String(cents).padStart(2, "0")}`) : null;

    return {
      title: seg.thread?.title ?? "рейс",
      number: seg.thread?.number ?? null,
      departure: seg.departure ?? null,
      arrival: seg.arrival ?? null,
      price: priceRaw,
    };
  });

  const mode = data.segments[0]?.thread?.transport_type || "mixed";
  const avgDuration = Math.round(
    data.segments.reduce((sum, s) => sum + (s.duration ?? 0), 0) / data.segments.length / 60
  );

  const result: TransportLeg = { from, to, mode, durationMinutes: avgDuration, options };
  transportCache.set(cacheKey, { expiresAt: Date.now() + DEFAULT_TTL, value: result });
  return result;
}

export function formatTransportContext(legs: TransportLeg[]): string {
  if (!legs.length) return "";
  const lines = legs.map((leg) => {
    const options = leg.options.length
      ? ` | Рейсы: ${leg.options
          .slice(0, 3)
          .map((o) => `${o.title} (${o.departure?.slice(11, 16) ?? "?"}–${o.arrival?.slice(11, 16) ?? "?"}${o.price ? `, ${o.price} BYN` : ""})`)
          .join("; ")}`
      : "";
    return `${leg.from} → ${leg.to}: ${leg.mode}, ~${leg.durationMinutes} мин${options}`;
  });
  return `=== Транспорт (Яндекс Расписания) ===\n${lines.join("\n")}`;
}