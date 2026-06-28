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

export function mapYandexSearchResponse(data: YandexSearchResponse): NormalizedYandexTransportOption[] {
  return (data.segments ?? []).map((segment, index) => {
    const thread = segment.thread;
    const title = thread?.title ?? thread?.short_title ?? segment.details?.[0]?.title ?? "Yandex schedule";
    const number = thread?.number ?? null;
    const transportType = normalizeTransportType(thread?.transport_type);
    const id = thread?.uid ?? `${transportType}-${number ?? "route"}-${segment.departure ?? index}`;

    return {
      id,
      transportType,
      title,
      fromTitle: segment.from?.title ?? data.search?.from?.title ?? "",
      toTitle: segment.to?.title ?? data.search?.to?.title ?? "",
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
    } satisfies NormalizedYandexTransportOption;
  });
}
