/**
 * server/src/seeds/attractionCatalogOverrides.ts
 *
 * Human-reviewed exceptions from Batch 15.
 * - `exclude: true` removes a duplicate from the canonical catalog.
 * - `category` is changed only where the old UI-era category was materially wrong.
 * - tags/aliases improve Russian FTS, embeddings and ILIKE fallback.
 */

import type { Attraction, AttractionCategory, RagCategory } from "./attractionTypes.js";

export type AttractionOverride = Partial<
  Pick<
    Attraction,
    | "category"
    | "subcategory"
    | "tags"
    | "aliases"
    | "aliasesEn"
    | "ragCategory"
    | "reviewStatus"
    | "lastVerifiedAt"
    | "workingHours"
    | "entryFee"
  >
> & {
  exclude?: boolean;
  canonicalId?: string;
  note?: string;
};

const militaryTags = ["военная история", "фортификация", "Беларусь"];
const memorialTags = ["мемориал", "историческая память", "Вторая мировая война", "Беларусь"];

export const ATTRACTION_OVERRIDES: Readonly<Record<string, AttractionOverride>> = {
  // --- Hard duplicate merges ---
  "stalin-line-historical-complex-loshany-minsk-region": {
    exclude: true,
    canonicalId: "stalin-line-loshan-minskaya-oblast",
    note: "Duplicate of the Batch 01 canonical record.",
  },
  // The raw Batch 12 ID was published once with a Cyrillic “ы” in the slug.
  "stalin-line-historical-complex-loshanы-minsk-region": {
    exclude: true,
    canonicalId: "stalin-line-loshan-minskaya-oblast",
    note: "Duplicate of the Batch 01 canonical record; malformed mixed-script legacy ID.",
  },
  "brest-railway-museum-brest": {
    exclude: true,
    canonicalId: "brest-railway-museum-brest-brestskaya-oblast",
    note: "Duplicate of the Batch 01 canonical record.",
  },
  "khatyn-state-memorial-complex-mokrad-minsk-region": {
    exclude: true,
    canonicalId: "khatyn-memorial-complex-khatyn-minskaya-oblast",
    note: "Duplicate of the Batch 01 canonical record.",
  },

  // --- Mandatory taxonomy corrections ---
  "khatyn-memorial-complex-khatyn-minskaya-oblast": {
    category: "memorial",
    subcategory: "civilian-victims-memorial",
    ragCategory: "memorial",
    tags: ["Хатынь", "мемориал", "мирные жители", "трагедия 1943 года", ...memorialTags],
    aliases: ["Государственный мемориальный комплекс «Хатынь»"],
  },
  "mound-of-glory-sloboda-minsk-region": {
    category: "memorial",
    subcategory: "war-memorial",
    ragCategory: "memorial",
    tags: ["Курган Славы", "операция Багратион", "военная техника", ...memorialTags],
  },
  "trostenets-memorial-complex-minsk": {
    category: "memorial",
    subcategory: "civilian-victims-memorial",
    ragCategory: "memorial",
    tags: ["Тростенец", "лагерь смерти", "жертвы нацизма", ...memorialTags],
  },
  "buinichi-field-memorial-complex-buinichi-mogilev-region": {
    category: "memorial",
    subcategory: "war-memorial",
    ragCategory: "memorial",
    tags: ["Буйничское поле", "оборона Могилёва", "противотанковый ров", ...memorialTags],
  },
  "proryv-memorial-complex-dvor-plino-vitebsk-region": {
    category: "memorial",
    subcategory: "war-memorial",
    ragCategory: "memorial",
    tags: ["Прорыв", "Ушачский район", "партизаны", ...memorialTags],
  },
  "ola-memorial-complex-chirkovichi-gomel-region": {
    category: "memorial",
    subcategory: "civilian-victims-memorial",
    ragCategory: "memorial",
    tags: ["Ола", "Светлогорский район", "жертвы нацизма", ...memorialTags],
  },

  // Fortification records retain legacy `fortress` for UI compatibility.
  "stalin-line-loshan-minskaya-oblast": {
    category: "fortress",
    subcategory: "defence-line",
    ragCategory: "military",
    tags: ["Линия Сталина", "Минский укрепрайон", "ДОТы", "траншеи", ...militaryTags],
  },
  "brest-fortress-brest-brestskaya-oblast": {
    category: "fortress",
    subcategory: "fortress-complex",
    ragCategory: "military",
    tags: ["Брестская крепость", "цитадель", "оборона 1941 года", ...militaryTags],
  },
  "fifth-fort-museum-brest": {
    category: "fortress",
    subcategory: "fort",
    ragCategory: "military",
    tags: ["5-й форт", "Брест", "казематы", ...militaryTags],
    aliases: ["Пятый форт Брестской крепости"],
  },
  "kamianets-tower-kamianets-brestskaya-oblast": {
    category: "fortress",
    subcategory: "defensive-tower",
    ragCategory: "military",
    tags: ["Каменецкая башня", "Белая вежа", "средневековье", "оборонная башня"],
    aliases: ["Белая вежа"],
  },

  // Religious-site precision without breaking existing church UI filter.
  "iwye-mosque-iwye-grodno-region": {
    subcategory: "mosque",
    ragCategory: "religious",
    tags: ["Ивьевская мечеть", "ислам", "белорусские татары", "деревянная архитектура", "Ивье"],
    aliases: ["Ивьевская татарская мечеть"],
  },

  // Industrial / museum disambiguation.
  "brest-railway-museum-brest-brestskaya-oblast": {
    category: "industrial",
    subcategory: "railway-museum",
    ragCategory: "industrial",
    tags: ["железнодорожный музей", "паровозы", "Брест", "техника", "музей под открытым небом"],
  },
  "maz-history-museum-minsk": {
    category: "museum",
    subcategory: "company-museum",
    ragCategory: "industrial",
    tags: ["МАЗ", "автомобилестроение", "музей предприятия", "Минск"],
  },
  "slutsk-belts-production-and-museum-slutsk": {
    category: "industrial",
    subcategory: "textile-production",
    ragCategory: "industrial",
    tags: ["Слуцкие пояса", "ткачество", "текстиль", "музей", "Слуцк"],
  },
  "orsha-mill-museum-orsha": {
    category: "museum",
    subcategory: "watermill-museum",
    ragCategory: "industrial",
    tags: ["Мельница", "Орша", "водяная мельница", "этнография", "промышленная архитектура"],
  },
  "dombrovka-lock-augustow-canal-sopotskin": {
    category: "industrial",
    subcategory: "canal-lock",
    ragCategory: "industrial",
    tags: ["Августовский канал", "шлюз Домбровка", "гидротехническое сооружение", "Сопоцкин"],
  },

  // Museum-first visitor experiences previously labelled estate.
  "francisak-bahusevic-museum-estate-kushlyany-grodno-region": {
    category: "museum",
    subcategory: "manor-museum",
    ragCategory: "heritage",
    tags: ["Кушляны", "Франтишек Богушевич", "литературный музей", "усадьба"],
  },
  "yanka-kupala-memorial-reserve-vyazynka-minsk-region": {
    category: "museum",
    subcategory: "house-museum",
    ragCategory: "heritage",
    tags: ["Вязынка", "Янка Купала", "дом-музей", "литература"],
  },
  "house-of-wankowicz-minsk": {
    category: "museum",
    subcategory: "house-museum",
    ragCategory: "heritage",
    tags: ["Дом Ваньковичей", "Минск", "искусство XIX века", "музей"],
  },
  "shirin-estate-hermanovichi-vitebsk-region": {
    category: "museum",
    subcategory: "manor-museum",
    ragCategory: "heritage",
    tags: ["Германовичи", "усадьба Ширинов", "Язеп Дроздович", "этнография"],
  },
};

export const EXCLUDED_LEGACY_IDS = new Set(
  Object.entries(ATTRACTION_OVERRIDES)
    .filter(([, override]) => override.exclude)
    .map(([id]) => id),
);
