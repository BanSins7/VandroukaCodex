export interface GuardedRoutePoint {
  name: string;
  coordinates: [number, number];
  [key: string]: unknown;
}

interface KnownCity {
  name: string;
  coordinates: [number, number];
  aliases: string[];
}

const KNOWN_CITIES: KnownCity[] = [
  { name: "Минск", coordinates: [53.9006, 27.5590], aliases: ["минск", "minsk", "мінск"] },
  { name: "Брест", coordinates: [52.0975, 23.7340], aliases: ["брест", "brest", "брэст"] },
  { name: "Гродно", coordinates: [53.6693, 23.8131], aliases: ["гродно", "grodno", "гродна"] },
  { name: "Витебск", coordinates: [55.1904, 30.2049], aliases: ["витебск", "vitebsk", "віцебск"] },
  { name: "Гомель", coordinates: [52.4345, 30.9754], aliases: ["гомель", "gomel"] },
  { name: "Могилев", coordinates: [53.9007, 30.3313], aliases: ["могилев", "могилёв", "mogilev", "магілёў"] },
  { name: "Полоцк", coordinates: [55.4869, 28.7856], aliases: ["полоцк", "polotsk", "полацк"] },
  { name: "Пинск", coordinates: [52.1229, 26.0951], aliases: ["пинск", "pinsk", "пінск"] },
  { name: "Лида", coordinates: [53.8881, 25.3028], aliases: ["лида", "lida", "ліда"] },
  { name: "Новогрудок", coordinates: [53.5951, 25.8194], aliases: ["новогрудок", "navahrudak", "навагрудак"] },
];

function distanceKm(a: [number, number], b: [number, number]): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function extractRequestedCities(message: string): KnownCity[] {
  const normalized = message.toLowerCase().replace(/ё/g, "е");
  const hits = KNOWN_CITIES.flatMap((city) => {
    const positions = city.aliases
      .map((alias) => normalized.indexOf(alias.replace(/ё/g, "е")))
      .filter((position) => position >= 0);
    return positions.length ? [{ city, position: Math.min(...positions) }] : [];
  }).sort((a, b) => a.position - b.position);

  return hits
    .map((hit) => hit.city)
    .filter((city, index, cities) => cities.findIndex((candidate) => candidate.name === city.name) === index);
}

export function guardDirectCityRoute<T extends GuardedRoutePoint>(
  message: string,
  points: T[]
): { destination?: string; points: T[] } {
  const requested = extractRequestedCities(message);
  if (requested.length < 2) return { points };

  const start = requested[0];
  const end = requested[requested.length - 1];
  const endpointRadiusKm = 30;

  const guarded = points.filter((point) =>
    distanceKm(point.coordinates, start.coordinates) <= endpointRadiusKm ||
    distanceKm(point.coordinates, end.coordinates) <= endpointRadiusKm
  );

  const ensureEndpoint = (city: KnownCity, list: T[], prepend: boolean) => {
    if (list.some((point) => distanceKm(point.coordinates, city.coordinates) <= endpointRadiusKm)) return list;
    const endpoint = {
      name: city.name,
      description: `Точка маршрута: ${city.name}`,
      coordinates: city.coordinates,
      category: "город",
      estimatedTime: "по маршруту",
      estimatedCost: 0,
    } as unknown as T;
    return prepend ? [endpoint, ...list] : [...list, endpoint];
  };

  let result = ensureEndpoint(start, guarded, true);
  result = ensureEndpoint(end, result, false);
  result.sort((a, b) => distanceKm(a.coordinates, start.coordinates) - distanceKm(b.coordinates, start.coordinates));

  return {
    destination: `${start.name} → ${end.name}`,
    points: result.slice(0, 6),
  };
}
