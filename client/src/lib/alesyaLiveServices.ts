import type { Trip } from "@/store/tripsStore";
import { buildYandexMapsRouteSearchUrl } from "@/lib/yandexMapsRoute";
import { isUnsafeLiveSource } from "@/lib/alesyaPolicy";

export type LiveServiceKind =
  | "hotel"
  | "restaurant"
  | "cafe"
  | "gas"
  | "pharmacy"
  | "transport"
  | "attraction"
  | "service";

export type LiveServiceItem = {
  title: string;
  snippet: string;
  url?: string;
  source: string;
  query: string;
};

export function collectAlesyaRouteStops(trip: Trip): Array<{ name: string; coordinates?: [number, number] }> {
  const out: Array<{ name: string; coordinates?: [number, number] }> = [];
  const seen = new Set<string>();
  const add = (name?: string, coordinates?: [number, number]) => {
    const clean = name?.trim();
    if (!clean || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    out.push({ name: clean, coordinates });
  };

  for (const point of trip.route?.points ?? []) add(point.name, point.coordinates);
  for (const point of trip.routePoints ?? []) add(point.name, point.coordinates);
  for (const stop of trip.creationState?.routePlanning?.selectedRouteStops ?? []) {
    if (stop && typeof stop === "object") {
      const s = stop as { name?: string; title?: string; coordinates?: [number, number] };
      add(s.name ?? s.title, s.coordinates);
    }
  }

  return out.slice(0, 10);
}

export function yandexServiceSearchUrl(trip: Trip, query: string, mode: "auto" | "mt" | "pd" = "auto"): string {
  const coordinates = collectAlesyaRouteStops(trip)
    .map((stop) => stop.coordinates)
    .filter((point): point is [number, number] => Array.isArray(point));
  const fromRoute = buildYandexMapsRouteSearchUrl(
    coordinates.map((point) => ({ coordinates: point })),
    query,
    mode
  );
  return fromRoute ?? `https://yandex.ru/maps/?${new URLSearchParams({ text: query }).toString()}`;
}

export async function fetchLiveServices(params: {
  kind: LiveServiceKind;
  trip: Trip;
  question: string;
  limit?: number;
}): Promise<LiveServiceItem[]> {
  const routeStops = collectAlesyaRouteStops(params.trip).map((stop) => stop.name);
  try {
    const res = await fetch("/api/ai/live-services", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: params.kind,
        routeStops,
        userQuery: params.question,
        limit: params.limit ?? 6,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { items?: LiveServiceItem[] };
    return Array.isArray(data.items)
      ? data.items.filter((item) => item.title?.trim() && item.url?.startsWith("http") && !isUnsafeLiveSource(item.title, item.url))
      : [];
  } catch {
    return [];
  }
}
