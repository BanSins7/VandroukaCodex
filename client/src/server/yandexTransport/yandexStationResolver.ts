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

/**
 * Latin → Cyrillic reverse aliasing.
 *
 * The Yandex stations_list endpoint returns settlement / station titles in
 * the user-requested language (`ru_RU` → Cyrillic, `en_US` → transliterated
 * Latin). The onboarding Bus resolver passes English hub titles (Minsk,
 * Brest, Dzerzhinsk, …) and the frontend search API is called with the
 * English city. This table translates well-known English labels to their
 * Cyrillic form BEFORE the substring search in the Belarus block, so a
 * request with `q=Minsk` actually finds `минск` entries.
 *
 * These aliases cover common Belarus hubs plus supported foreign departure
 * and pickup cities. They affect transport stations only, never tourist POIs.
 */
const LATIN_TO_CYRILLIC: Record<string, string> = {
  minsk: "минск",
  brest: "брест",
  grodno: "гродно",
  vitebsk: "витебск",
  gomel: "гомель",
  mogilev: "могилев",
  novogrudok: "новогрудок",
  dzerzhinsk: "дзержинск",
  baranovichi: "барановичи",
  bereza: "берёза",
  drogichin: "дрогичин",
  ivanovo: "иваново",
  pinsk: "пинск",
  mir: "мир",
  korelichi: "кореличи",
  karelichy: "кореличи",
  nesvizh: "несвиж",
  hrodna: "гродно",
  homel: "гомель",
  mahilyow: "могилёв",
  navahrudak: "новогрудок",
  byarosa: "берёза",
  ivanava: "иваново",
  moscow: "москва",
  moskva: "москва",
  "saint petersburg": "санкт-петербург",
  "st petersburg": "санкт-петербург",
  tashkent: "ташкент",
  beijing: "пекин",
  warsaw: "варшава",
  vilnius: "вильнюс",
  riga: "рига",
};

function tryCyrillicAlias(query: string): string | null {
  const norm = normalizeText(query);
  return LATIN_TO_CYRILLIC[norm] ?? null;
}

function stationSearchRank(item: YandexStationSearchItem, needles: string[]): number {
  const title = normalizeText(item.title);
  const settlement = normalizeText(item.settlementTitle ?? "");
  const exact = needles.some((needle) => title === needle || settlement === needle);
  const prefix = needles.some((needle) => title.startsWith(needle) || settlement.startsWith(needle));
  const belarus = /беларус|belarus|bielarus/i.test(item.countryTitle ?? "");
  return (exact ? 100 : prefix ? 50 : 0) + (belarus ? 10 : 0) + (item.code.startsWith("c") ? 2 : 0);
}

export async function searchYandexStations(query: string, lang = "ru_RU"): Promise<YandexStationSearchItem[]> {
  const data = await getYandexStationsList(lang);
  const needle = normalizeText(query);
  const cyrillicNeedle = tryCyrillicAlias(query);
  if (needle.length < 2 && (!cyrillicNeedle || cyrillicNeedle.length < 2)) return [];

  const result: YandexStationSearchItem[] = [];
  for (const country of data.countries ?? []) {
    const countryTitle = country.title ?? null;
    for (const region of country.regions ?? []) {
      for (const settlement of region.settlements ?? []) {
        // Settlement-level codes are Yandex city codes (format `c###`).
        // Yandex `/v3.0/search/` accepts both station codes (`s###`) AND
        // city codes as `from`/`to` arguments — using a city code opens the
        // search to ALL stations/bus stops in that settlement, which is the
        // expected behaviour for intercity bus "from nearest hub" resolve.
        const settlementCode = settlement.codes?.yandex_code ?? settlement.codes?.yandex;
        const settlementTitle = settlement.title ?? null;
        if (settlementCode && settlementTitle) {
          const sHaystack = normalizeText(`${settlementTitle} ${region.title ?? ""} ${countryTitle}`);
          if (sHaystack.includes(needle) || (cyrillicNeedle && sHaystack.includes(cyrillicNeedle))) {
            result.push({
              code: settlementCode,
              title: settlementTitle,
              settlementTitle,
              regionTitle: region.title ?? null,
              countryTitle,
              transportType: "unknown",
            });
            continue;
          }
        }

        for (const station of settlement.stations ?? []) {
          const code = station.codes?.yandex;
          const title = station.title;
          if (!code || !title) continue;

          const haystack = normalizeText(`${title} ${settlementTitle ?? ""} ${region.title ?? ""}`);
          if (!haystack.includes(needle) && (!cyrillicNeedle || !haystack.includes(cyrillicNeedle))) continue;

          result.push({
            code,
            title,
            settlementTitle,
            regionTitle: region.title ?? null,
            countryTitle,
            transportType: normalizeTransportType(station.transport_type),
          });
        }
      }
    }
  }

  const needles = [needle, cyrillicNeedle].filter((value): value is string => Boolean(value));
  return result.sort((a, b) => stationSearchRank(b, needles) - stationSearchRank(a, needles)).slice(0, 20);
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
