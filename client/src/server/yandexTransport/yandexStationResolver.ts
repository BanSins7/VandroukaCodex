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
 * All keys are verified against the stations_list response — only the
 * Belarus hubs the project currently ships through.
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
};

function tryCyrillicAlias(query: string): string | null {
  const norm = normalizeText(query);
  return LATIN_TO_CYRILLIC[norm] ?? null;
}

export async function searchYandexStations(query: string, lang = "ru_RU"): Promise<YandexStationSearchItem[]> {
  const data = await getYandexStationsList(lang);
  const needle = normalizeText(query);
  const cyrillicNeedle = tryCyrillicAlias(query);
  if (needle.length < 2 && (!cyrillicNeedle || cyrillicNeedle.length < 2)) return [];

  const result: YandexStationSearchItem[] = [];
  for (const country of data.countries ?? []) {
    const countryTitle = country.title ?? null;
    const isBelarus = /беларус|belarus|bielarus/i.test(countryTitle ?? "");
    if (!isBelarus) continue;

    for (const region of country.regions ?? []) {
      for (const settlement of region.settlements ?? []) {
        // Settlement-level codes are Yandex city codes (format `c###`).
        // Yandex `/v3.0/search/` accepts both station codes (`s###`) AND
        // city codes as `from`/`to` arguments — using a city code opens the
        // search to ALL stations/bus stops in that settlement, which is the
        // expected behaviour for intercity bus "from nearest hub" resolve.
        const settlementCode = settlement.codes?.yandex_code;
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
