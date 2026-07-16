import {
  NormalizedYandexTransportOption,
  YandexSearchResponse,
  YandexSearchSegment,
  YandexTransportType,
} from "./yandexTransportTypes";

function normalizeTransportType(type?: string): YandexTransportType {
  if (type === "train") return "train";
  if (type === "bus") return "bus";
  if (type === "plane") return "flight";
  if (type === "suburban") return "suburban";
  return "unknown";
}

function priceFromSegment(segment: YandexSearchSegment): number | null {
  const place = segment.tickets_info?.places?.find((item) => item.price?.whole != null);
  if (!place?.price) return null;
  return Number(`${place.price.whole}.${String(place.price.cents ?? 0).padStart(2, "0")}`);
}

interface SegmentContext {
  /** When true, the option describes an interval route (Yandex `interval_segments`). */
  isInterval: boolean;
  /** Total options length — used to deduplicate ids. */
  indexBase: number;
}

function mapSegment(
  data: YandexSearchResponse,
  segment: YandexSearchSegment,
  ctx: SegmentContext,
): NormalizedYandexTransportOption {
  const thread = segment.thread;
  const title = thread?.title ?? thread?.short_title ?? segment.details?.[0]?.title ?? "Yandex schedule";
  const number = thread?.number ?? null;
  const transportType = normalizeTransportType(thread?.transport_type);
  const id = thread?.uid ?? `${transportType}-${number ?? "route"}-${segment.departure ?? ctx.indexBase}`;
  const fromTitle = segment.from?.title ?? data.search?.from?.title ?? "";
  const toTitle = segment.to?.title ?? data.search?.to?.title ?? "";

  return {
    id,
    transportType,
    title,
    fromTitle,
    toTitle,
    departureTime: segment.departure ?? null,
    arrivalTime: segment.arrival ?? null,
    durationMinutes: Math.round((segment.duration ?? 0) / 60),
    price: priceFromSegment(segment),
    currency: "BYN",
    carrier: thread?.carrier?.title ?? null,
    number,
    sourceUrl: null,
    canBookDirectly: false,
    actionLabel: "Open schedule",
    // Interval routes have no concrete departure/arrival timestamps — mark them
    // as "interval/flexible" so the UI can render "every ~30 min" instead of a
    // (blank) timetable entry. Reuse `hasTransfers` to flag interval routes —
    // the onboarding UI already differentiates transfer vs. interval shapes.
    hasTransfers: !!segment.has_transfers || ctx.isInterval,
  };
}

/**
 * Normalize both `segments` (concrete departures) and `interval_segments`
 * (route runs every N min, no fixed timetable) into a single sorted option list.
 *
 * Bus mode benefits the most from `interval_segments` — many Belarus intercity
 * minibus routes come back as interval routes (e.g. Minsk ↔ Brest runs
 * "every 30–60 min during the day").
 */
export function mapYandexSearchResponse(data: YandexSearchResponse): NormalizedYandexTransportOption[] {
  const fixed = data.segments ?? [];
  const intervals = data.interval_segments ?? [];
  const fixedOptions = fixed.map((segment, index) =>
    mapSegment(data, segment, { isInterval: false, indexBase: index }),
  );
  const intervalOptions = intervals.map((segment, index) =>
    mapSegment(data, segment, { isInterval: true, indexBase: fixed.length + index }),
  );
  return [...fixedOptions, ...intervalOptions].sort((a, b) => {
    if (!a.departureTime && !b.departureTime) return 0;
    if (!a.departureTime) return 1;
    if (!b.departureTime) return -1;
    return a.departureTime.localeCompare(b.departureTime);
  });
}
