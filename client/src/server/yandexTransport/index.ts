import { mapYandexSearchResponse } from "./yandexTransportMapper";
import { resolveYandexStationCode, searchYandexStations } from "./yandexStationResolver";
import { searchYandexSegments } from "./yandexTransportClient";
import {
  NormalizedYandexRouteResponse,
  YandexTransportError,
} from "./yandexTransportTypes";

export { searchYandexStations, YandexTransportError };

function cleanLang(lang: string | null): string {
  if (lang === "en_US" || lang === "be_BY" || lang === "tr_TR" || lang === "uk_UA") return lang;
  return "ru_RU";
}

function cleanDate(date: string | null): string {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
  return new Date().toISOString().slice(0, 10);
}

export async function getYandexTransportRoute(params: {
  from?: string | null;
  to?: string | null;
  fromStationCode?: string | null;
  toStationCode?: string | null;
  date?: string | null;
  transportTypes?: string | null;
  lang?: string | null;
}): Promise<NormalizedYandexRouteResponse> {
  const lang = cleanLang(params.lang ?? null);
  const date = cleanDate(params.date ?? null);
  const from = params.fromStationCode?.trim() || await resolveYandexStationCode(params.from?.trim() ?? "", lang);
  const to = params.toStationCode?.trim() || await resolveYandexStationCode(params.to?.trim() ?? "", lang);

  const data = await searchYandexSegments({
    from,
    to,
    date,
    lang,
    transport_types: params.transportTypes?.trim() || undefined,
    transfers: true,
  });
  const options = mapYandexSearchResponse(data);

  if (!options.length) {
    throw new YandexTransportError("YANDEX_ROUTE_NOT_FOUND", "No public transport options found", 404);
  }

  return {
    source: "yandex-rasp",
    from: data.search?.from?.title ?? params.from ?? from,
    to: data.search?.to?.title ?? params.to ?? to,
    date,
    options,
  };
}
