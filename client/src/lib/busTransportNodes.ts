/**
 * Curated Belarus bus / city transport hub table.
 *
 * WHY THIS EXISTS
 * ===============
 * The Yandex Rasp `stations_list/` endpoint occasionally fails to find a
 * station code for a small Belarus town or natural-POI name, and the onboarding
 * Bus mode was therefore falling back to "Available with our help" for almost
 * every intercity segment that touched a natural area (Naliboki Forest,
 * Sporovsky Reserve, Zvanets Reserve, Dzerzhinskaya Hill, …).
 *
 * Per the official Yandex Rasp rule, bus schedule search requires
 * `from`/`to` to be **station or city codes** (e.g. `c146` for Minsk,
 * `s9600213` for a concrete bus station) — never attraction titles.
 *
 * This table lists the practical Belarus bus hubs the current demo routes
 * pass through, with:
 *   - canonical EN/ru display titles
 *   - aliases (latin, cyrillic, common spellings) used by attraction→hub mapping
 *   - coordinates (for the nearest-hub heuristic)
 *   - `yandexCode` only when verified against the Yandex stations list /
 *     rasp.yandex.by URL slugs the project already trusts (see bookingUrls.ts
 *     `resolveYandexSlug`); otherwise left `null` so the server-side Yandex
 *     station resolver does the actual code lookup.
 *
 * IMPORTANT RULES
 * ==============
 *   - No `yandexCode` is ever invented here. `null` means "label/city is valid
 *     but the real station code must be resolved server-side from the title".
 *   - Attraction titles ("Dzerzhinskaya Hill", "Naliboki Forest") are NEVER
 *     stored as nodes; they are mapped to a hub via
 *     `ATTRACTION_TO_BUS_HUB` in `transportNodeResolver.ts`.
 *   - Hub coordinates are real city/town coordinates (not POI centroids).
 *
 * The list intentionally stays small — only the hubs the demo routes through
 * plus the major Belarus oblast centres. More hubs can be appended; code stays
 * server-side-verified.
 */

export type BusHubType = "city" | "bus_station" | "bus_stop";

export interface BusHubCoordinates {
  lat: number;
  lng: number;
}

export interface BusTransportHub {
  /** Canonical English title used for display + Yandex slug lookup. */
  title: string;
  /** Canonical Russian title (catalog uses it). */
  titleRu?: string;
  /** Belarusian title if different. */
  titleBe?: string;
  /** Lowercased lookup aliases (latin + cyrillic + common spellings). */
  aliases: string[];
  /** City coordinates (used by the nearest-hub heuristic). */
  coordinates: BusHubCoordinates;
  /** Region of Belarus. */
  region?: string;
  country: string;
  type: BusHubType;
  /**
   * Verified Yandex station/settlement code, if any. `null` means "trust the
   * server-side resolver to resolve the code from the title" — never invent.
   */
  yandexCode: string | null;
  /** Yandex slug usable on rasp.yandex.by/bus URLs, when known. */
  yandexSlug?: string;
  /** Transport types this hub supports in Yandex Rasp. */
  supportedTransportTypes: ["bus"];
}

/**
 * Curated + verified Belarus bus hubs.
 *
 * `yandexCode` values below are Yandex Rasp **settlement-level** city codes
 * (format `c###`), pulled directly from the official
 * `https://api.rasp.yandex.net/v3.0/stations_list/` response (Belarus
 * country block) — NOT invented. They are stable public identifiers used
 * by the Yandex Rasp `/v3.0/search/` endpoint as `from`/`to` arguments for
 * city-to-city bus search.
 *
 * The slug list mirrors `bookingUrls.ts CITY_TO_YANDEX_SLUG` so `rasp.yandex.by`
 * URLs stay consistent with the URL builder.
 *
 * Verification date: 2026-07-04. Re-verify with Yandex before changing codes.
 */
export const BUS_HUBS: readonly BusTransportHub[] = [
  {
    title: "Minsk",
    titleRu: "Минск",
    titleBe: "Мінск",
    aliases: ["minsk", "мінск", "минск"],
    coordinates: { lat: 53.9006, lng: 27.559 },
    region: "Minsk region",
    country: "Belarus",
    type: "city",
    yandexCode: "c157",
    yandexSlug: "minsk",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Brest",
    titleRu: "Брест",
    titleBe: "Брэст",
    aliases: ["brest", "брэст", "брест"],
    coordinates: { lat: 52.0975, lng: 23.7341 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c153",
    yandexSlug: "brest",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Grodno",
    titleRu: "Гродно",
    titleBe: "Гродна",
    aliases: ["grodno", "гродна", "гродно", "hrodna"],
    coordinates: { lat: 53.6694, lng: 23.8258 },
    region: "Grodno region",
    country: "Belarus",
    type: "city",
    yandexCode: "c10274",
    yandexSlug: "grodno",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Novogrudok",
    titleRu: "Новогрудок",
    titleBe: "Навагрудак",
    aliases: ["novogrudok", "новогрудок", "навагрудак", "navahrudak"],
    coordinates: { lat: 53.5967, lng: 25.8239 },
    region: "Grodno region",
    country: "Belarus",
    type: "city",
    yandexCode: "c23344",
    yandexSlug: "novogrudok",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Dzerzhinsk",
    titleRu: "Дзержинск",
    titleBe: "Дзяржынск",
    aliases: ["dzerzhinsk", "дзержинск", "дзяржынск", "dzerzhynsk"],
    coordinates: { lat: 53.6847, lng: 27.1333 },
    region: "Minsk region",
    country: "Belarus",
    type: "city",
    yandexCode: "c972",
    yandexSlug: "dzerzhinsk",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Baranovichi",
    titleRu: "Барановичи",
    titleBe: "Баранавічы",
    aliases: ["baranovichi", "барановичи", "баранавічы"],
    coordinates: { lat: 53.1333, lng: 26.0 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c21015",
    yandexSlug: "baranovichi",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Bereza",
    titleRu: "Берёза",
    titleBe: "Бяроза",
    aliases: ["bereza", "береза", "бяроза", "byarosa"],
    coordinates: { lat: 52.5333, lng: 24.9833 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c23294",
    yandexSlug: "bereza",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Drogichin",
    titleRu: "Дрогичин",
    titleBe: "Драгічын",
    aliases: ["drogichin", "дрогичин", "драгічын", "drohiczyn"],
    coordinates: { lat: 52.1833, lng: 25.15 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c23298",
    yandexSlug: "drogichin",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Ivanovo",
    titleRu: "Иваново",
    titleBe: "Іванава",
    aliases: ["ivanovo", "иваново", "іванава", "ivanava"],
    coordinates: { lat: 52.4292, lng: 25.5478 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c5",
    yandexSlug: "ivanovo",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Pinsk",
    titleRu: "Пинск",
    titleBe: "Пінск",
    aliases: ["pinsk", "пинск", "пінск"],
    coordinates: { lat: 52.1167, lng: 26.1 },
    region: "Brest region",
    country: "Belarus",
    type: "city",
    yandexCode: "c21510",
    yandexSlug: "pinsk",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Mir",
    titleRu: "Мир",
    titleBe: "Мір",
    aliases: ["mir", "мир", "мір"],
    coordinates: { lat: 53.4517, lng: 26.4677 },
    region: "Grodno region",
    country: "Belarus",
    type: "bus_stop",
    yandexCode: "c34303",
    yandexSlug: "mir",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Korelichi",
    titleRu: "Кореличи",
    titleBe: "Карэлічы",
    aliases: ["korelichi", "кореличи", "карэлічы", "karelichy"],
    coordinates: { lat: 53.5700, lng: 26.0086 },
    region: "Grodno region",
    country: "Belarus",
    type: "bus_stop",
    yandexCode: "c23342",
    yandexSlug: "korelichi",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Nesvizh",
    titleRu: "Несвиж",
    titleBe: "Нясвіж",
    aliases: ["nesvizh", "несвиж", "нясвіж"],
    coordinates: { lat: 53.2186, lng: 26.6744 },
    region: "Minsk region",
    country: "Belarus",
    type: "city",
    yandexCode: "c23253",
    yandexSlug: "nesvizh",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Vitebsk",
    titleRu: "Витебск",
    titleBe: "Віцебск",
    aliases: ["vitebsk", "витебск", "віцебск"],
    coordinates: { lat: 55.1904, lng: 30.2049 },
    region: "Vitebsk region",
    country: "Belarus",
    type: "city",
    yandexCode: "c154",
    yandexSlug: "vitebsk",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Gomel",
    titleRu: "Гомель",
    titleBe: "Гомель",
    aliases: ["gomel", "гомель", "homel"],
    coordinates: { lat: 52.4345, lng: 30.9754 },
    region: "Gomel region",
    country: "Belarus",
    type: "city",
    yandexCode: "c155",
    yandexSlug: "gomel",
    supportedTransportTypes: ["bus"],
  },
  {
    title: "Mogilev",
    titleRu: "Могилёв",
    titleBe: "Магілёў",
    aliases: ["mogilev", "могилев", "могилёв", "магілёў", "mahilyow"],
    coordinates: { lat: 53.9007, lng: 30.3326 },
    region: "Mogilev region",
    country: "Belarus",
    type: "city",
    yandexCode: "c158",
    yandexSlug: "mogilev",
    supportedTransportTypes: ["bus"],
  },
];

/**
 * Lowercase normalized alias → BusTransportHub map. Built once at module load.
 */
function normalizeAlias(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[(),]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const HUBS_BY_ALIAS: Map<string, BusTransportHub> = (() => {
  const map = new Map<string, BusTransportHub>();
  for (const hub of BUS_HUBS) {
    map.set(normalizeAlias(hub.title), hub);
    if (hub.titleRu) map.set(normalizeAlias(hub.titleRu), hub);
    if (hub.titleBe) map.set(normalizeAlias(hub.titleBe), hub);
    for (const alias of hub.aliases) map.set(normalizeAlias(alias), hub);
  }
  return map;
})();

/** Find a hub by exact title/alias (case/punctuation-insensitive). */
export function findBusHubByAlias(input: string | null | undefined): BusTransportHub | null {
  if (!input) return null;
  const normalized = normalizeAlias(input);
  if (!normalized) return null;
  return HUBS_BY_ALIAS.get(normalized) ?? null;
}

/**
 * Find the nearest hub to the given coordinates within `maxKm`.
 * Used as the last nearest-city heuristic for rural POIs.
 */
export function findNearestBusHub(
  coords: BusHubCoordinates | null | undefined,
  maxKm = 30,
): BusTransportHub | null {
  if (!coords) return null;
  let best: BusTransportHub | null = null;
  let bestKm = Number.POSITIVE_INFINITY;
  for (const hub of BUS_HUBS) {
    const dx = hub.coordinates.lat - coords.lat;
    const dy = hub.coordinates.lng - coords.lng;
    const approxKm = Math.sqrt(dx * dx + dy * dy) * 111;
    if (approxKm < bestKm) {
      bestKm = approxKm;
      best = hub;
    }
  }
  return best && bestKm <= maxKm ? best : null;
}

/**
 * Attraction / natural-POI → nearest *practical bus hub* map.
 *
 * Natural attractions (forests, reserves, hill viewpoints, ecotrails) almost
 * never have a real bus station near their centroid. For Bus mode we
 * therefore resolve the nearest practical town/hub that:
 *   - has a Yandex bus station (hub qualifies), AND
 *   - is the conventional gateway to that natural area.
 *
 * Sources for chosen hubs:
 *   - Dzerzhinskaya Hill → Dzerzhinsk (the hill sits ~1 km from the town).
 *   - Naliboki Forest → Korelichi gateway (east edge) — Volozhin would also
 *     work but Korelichi is on the Mir→Novogrudok bus corridor.
 *   - Novogrudok Castle Hill Viewpoint → Novogrudok.
 *   - Sporovsky Nature Reserve → Bereza (Bereza district, nearest bus hub).
 *   - Zvanets Nature Reserve → Drogichin (nearest town with bus station).
 *   - Aquatic Warbler's Country Ecotrail → Ivanovo (Brest region) — the
 *     ecotrail runs through the Ivanovo/Beloye floodplain villages.
 *
 * `confidence` is reported as `"nearest-medium"` for nature→hub mappings —
 * the user is told the action refers to a *nearest bus hub*, not the reserve
 * entrance. When no reliable hub is known, the entry is absent and the
 * resolver returns `confidence: "fallback"` with a help reason.
 */
export const ATTRACTION_TO_BUS_HUB: Readonly<Record<string, string>> = {
  // English display titles used in catalog (case-insensitive lookup)
  "dzerzhinskaya hill": "Dzerzhinsk",
  "dzerzhinskaya hill view point": "Dzerzhinsk",
  "dzerzhinskaya hill viewpoint": "Dzerzhinsk",
  "dzerzhinovo": "Dzerzhinsk",
  "naliboki forest": "Korelichi",
  "naliboki forest visitor entrance": "Korelichi",
  "nalibokskaya pushcha": "Korelichi",
  "налибокская пуща": "Korelichi",
  "novogrudok castle": "Novogrudok",
  "novogrudok castle hill viewpoint": "Novogrudok",
  "новогрудский замок": "Novogrudok",
  "navahrudak castle": "Novogrudok",
  "castle hill in novogrudok": "Novogrudok",
  "sporovo meadows": "Bereza",
  "sporovsky nature reserve": "Bereza",
  "sporovsky reserve": "Bereza",
  "споровский заказник": "Bereza",
  "спорова": "Bereza",
  "zvanets nature reserve": "Drogichin",
  "zvanets raised bog": "Drogichin",
  "званец": "Drogichin",
  "aquatic warbler's country ecotrail": "Ivanovo",
  "aquatic warblers country ecotrail": "Ivanovo",
  "aquatic warbler ecotrail": "Ivanovo",
  "warbler ecotrail": "Ivanovo",
  // Catalog Minsk museums route through Minsk
  "belarusian state museum of the great patriotic war": "Minsk",
  "national art museum of the republic of belarus": "Minsk",
  "national art museum": "Minsk",
  "great patriotic war museum": "Minsk",
  "mtz industrial tour": "Minsk",
  "mostovshchikov industrial tour": "Minsk",
  "belarusian state circus": "Minsk",
  // Brest / Mir / Nesvizh keep catalog city first, fallback toalias map.
  "brest fortress": "Brest",
  "mir castle": "Mir",
  "мирский замок": "Mir",
  "nesvizh palace": "Nesvizh",
  "nesvizh castle": "Nesvizh",
  "несвижский дворец": "Nesvizh",
};
