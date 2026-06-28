import { getYandexStationsList } from "./yandexTransportClient";
import { YandexStationSearchItem, YandexTransportType, YandexTransportError } from "./yandexTransportTypes";

function normalizeTransportType(type?: string): YandexTransportType {
  if (type === "train") return "train";
  if (type === "bus") return "bus";
  if (type === "plane") return "flight";
  if (type === "suburban") return "suburban";
  return "unknown";
}

function normalizeText(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е").trim();
}

export async function searchYandexStations(query: string, lang = "ru_RU"): Promise<YandexStationSearchItem[]> {
  const data = await getYandexStationsList(lang);
  const needle = normalizeText(query);
  if (needle.length < 2) return [];

  const result: YandexStationSearchItem[] = [];
  for (const country of data.countries ?? []) {
    const countryTitle = country.title ?? null;
    const isBelarus = /беларус|belarus|bielarus/i.test(countryTitle ?? "");
    if (!isBelarus) continue;

    for (const region of country.regions ?? []) {
      for (const settlement of region.settlements ?? []) {
        for (const station of settlement.stations ?? []) {
          const code = station.codes?.yandex;
          const title = station.title;
          if (!code || !title) continue;

          const haystack = normalizeText(`${title} ${settlement.title ?? ""} ${region.title ?? ""}`);
          if (!haystack.includes(needle)) continue;

          result.push({
            code,
            title,
            settlementTitle: settlement.title ?? null,
            regionTitle: region.title ?? null,
            countryTitle,
            transportType: normalizeTransportType(station.transport_type),
          });
        }
      }
    }
  }

  return result.slice(0, 20);
}

export async function resolveYandexStationCode(query: string, lang = "ru_RU"): Promise<string> {
  const stations = await searchYandexStations(query, lang);
  const first = stations[0];
  if (!first) {
    throw new YandexTransportError(
      "YANDEX_STATION_NOT_FOUND",
      `Yandex station was not found for "${query}"`,
      404
    );
  }
  return first.code;
}
