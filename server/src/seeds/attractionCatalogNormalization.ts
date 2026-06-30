/**
 * server/src/seeds/attractionCatalogNormalization.ts
 *
 * One canonical ingestion path for every Batch 01–15 record.
 * This file deliberately centralises RAG enrichment and hard duplicate removal
 * instead of maintaining a second hand-copied 200+ item dataset.
 */

import type {
  AppGroup,
  Attraction,
  AttractionCategory,
  RagCategory,
  ReviewStatus,
} from "./attractionTypes.js";
import {
  ATTRACTION_OVERRIDES,
  EXCLUDED_LEGACY_IDS,
  type AttractionOverride,
} from "./attractionCatalogOverrides.js";

const FOOD_CATEGORIES = new Set<AttractionCategory>([
  "restaurant",
  "cafe",
  "market",
  "food-workshop",
  "food-production-tour",
  "farm-tasting",
  "beverage-museum",
  "beverage-production-tour",
]);

const ENTERTAINMENT_CATEGORIES = new Set<AttractionCategory>([
  "zoo",
  "circus",
  "children-railway",
  "water-park",
  "interactive-museum",
  "karting",
  "active-recreation",
  "theatre",
]);

const DYNAMIC_CATEGORIES = new Set<AttractionCategory>([
  ...FOOD_CATEGORIES,
  ...ENTERTAINMENT_CATEGORIES,
  "industrial",
]);

const CATEGORY_TAGS: Readonly<Record<AttractionCategory, string[]>> = {
  castle: ["замок", "историческое наследие", "архитектура"],
  palace: ["дворец", "историческое наследие", "архитектура"],
  church: ["религия", "храм", "архитектура"],
  nature: ["природа", "экотуризм"],
  museum: ["музей", "культура"],
  fortress: ["фортификация", "военная история"],
  industrial: ["промышленное наследие", "техника"],
  estate: ["усадьба", "историческое наследие"],
  restaurant: ["еда", "ресторан", "местная кухня"],
  cafe: ["еда", "кафе"],
  market: ["еда", "рынок", "локальные продукты"],
  "food-workshop": ["еда", "мастер-класс", "гастрономия"],
  "food-production-tour": ["еда", "производство", "экскурсия"],
  "farm-tasting": ["еда", "дегустация", "ферма"],
  "beverage-museum": ["напитки", "музей", "дегустация"],
  "beverage-production-tour": ["напитки", "производство", "экскурсия"],
  zoo: ["животные", "семейный отдых"],
  circus: ["семейный отдых", "представление"],
  "children-railway": ["семейный отдых", "железная дорога"],
  "water-park": ["семейный отдых", "активный отдых", "бассейны"],
  "interactive-museum": ["интерактивный музей", "семейный отдых"],
  karting: ["картинг", "активный отдых"],
  "active-recreation": ["активный отдых"],
  theatre: ["театр", "культура", "спектакль"],
  memorial: ["мемориал", "историческая память"],
};

function uniqueNonEmpty(values: Array<string | undefined | null>): string[] {
  return [...new Set(
    values
      .flatMap((value) => (value ? value.split(",") : []))
      .map((value) => value.trim())
      .filter(Boolean),
  )];
}

function inferAppGroup(category: AttractionCategory): AppGroup {
  if (category === "nature") return "nature";
  if (FOOD_CATEGORIES.has(category)) return "food";
  if (ENTERTAINMENT_CATEGORIES.has(category)) return "entertainment";
  return "culture";
}

function inferRagCategory(category: AttractionCategory): RagCategory {
  if (category === "nature") return "nature";
  if (FOOD_CATEGORIES.has(category)) return "food";
  if (ENTERTAINMENT_CATEGORIES.has(category)) return "entertainment";
  if (category === "memorial") return "memorial";
  if (category === "fortress") return "military";
  if (category === "church") return "religious";
  if (category === "industrial") return "industrial";
  return "heritage";
}

function inferSubcategory(attraction: Attraction): string | undefined {
  const text = `${attraction.name} ${attraction.description}`.toLowerCase();

  if (attraction.category === "church") {
    if (text.includes("мечет")) return "mosque";
    if (text.includes("синагог")) return "synagogue";
    if (text.includes("монастыр")) return "monastery";
    if (text.includes("костёл") || text.includes("костел")) return "catholic-church";
    return "orthodox-church";
  }

  if (attraction.category === "fortress") {
    if (text.includes("форт")) return "fort";
    if (text.includes("линия сталина") || text.includes("укрепрайон")) return "defence-line";
    if (text.includes("башн")) return "defensive-tower";
    return "fortress-complex";
  }

  if (attraction.category === "memorial") {
    if (text.includes("мирн") || text.includes("жертв") || text.includes("лагер")) {
      return "civilian-victims-memorial";
    }
    return "war-memorial";
  }

  if (attraction.category === "industrial") {
    if (text.includes("железнодорож")) return "railway-museum";
    if (text.includes("шлюз") || text.includes("канал")) return "canal-lock";
    if (text.includes("мельниц")) return "watermill";
    if (text.includes("стекл")) return "glassworks";
    if (text.includes("керамик")) return "ceramics-factory";
    if (text.includes("ткач") || text.includes("пояс")) return "textile-production";
    if (text.includes("экскурси")) return "factory-tour";
    return "industrial-site";
  }

  if (attraction.category === "museum") {
    if (text.includes("железнодорож")) return "railway-museum";
    if (text.includes("мельниц")) return "watermill-museum";
    if (text.includes("усадьб") || text.includes("дом-музей")) return "house-museum";
    if (text.includes("искусств")) return "art-museum";
    if (text.includes("этнограф")) return "ethnographic-museum";
    return "museum";
  }

  if (attraction.category === "nature") {
    if (text.includes("экотроп") || text.includes("тропа")) return "ecotrail";
    if (text.includes("птиц") || text.includes("орнитолог")) return "birdwatching";
    if (text.includes("озер")) return "lake";
    if (text.includes("болот")) return "wetland";
    if (text.includes("криниц") || text.includes("источник")) return "spring";
    if (text.includes("смотров")) return "viewpoint";
    return "nature-site";
  }

  return attraction.category;
}

function applyOverride(attraction: Attraction, override?: AttractionOverride): Attraction {
  if (!override) return attraction;

  const {
    exclude: _exclude,
    canonicalId: _canonicalId,
    note: _note,
    tags,
    aliases,
    aliasesEn,
    ...patch
  } = override;

  return {
    ...attraction,
    ...patch,
    tags: uniqueNonEmpty([...(attraction.tags ?? []), ...(tags ?? [])]),
    aliases: uniqueNonEmpty([...(attraction.aliases ?? []), ...(aliases ?? [])]),
    aliasesEn: uniqueNonEmpty([...(attraction.aliasesEn ?? []), ...(aliasesEn ?? [])]),
  };
}

/**
 * Enriches a single original seed entry without changing its factual description.
 * It adds searchable metadata only; content claims remain in the source batch.
 */
export function enrichAttractionForRag(attraction: Attraction): Attraction {
  const override = ATTRACTION_OVERRIDES[attraction.id];
  const patched = applyOverride(attraction, override);
  const category = patched.category;
  const reviewStatus: ReviewStatus =
    patched.reviewStatus ??
    (DYNAMIC_CATEGORIES.has(category) || patched.entryFee !== null || Boolean(patched.workingHours)
      ? "needs-review"
      : "approved");

  return {
    ...patched,
    country: patched.country ?? "Беларусь",
    appGroup: patched.appGroup ?? inferAppGroup(category),
    ragCategory: patched.ragCategory ?? inferRagCategory(category),
    subcategory: patched.subcategory ?? inferSubcategory(patched),
    tags: uniqueNonEmpty([
      patched.name,
      patched.nameEn,
      patched.city,
      patched.region,
      category,
      ...(CATEGORY_TAGS[category] ?? []),
      ...(patched.tags ?? []),
      ...(patched.aliases ?? []),
      ...(patched.aliasesEn ?? []),
    ]),
    aliases: uniqueNonEmpty(patched.aliases ?? []),
    aliasesEn: uniqueNonEmpty(patched.aliasesEn ?? []),
    reviewStatus,
  };
}

/**
 * Canonical catalog used by the seeding pipeline and /api/rag/reindex.
 * Expected input: all raw arrays from Batch 01 through Batch 15.
 */
export function buildCanonicalCatalog(rawAttractions: readonly Attraction[]): Attraction[] {
  const seenIds = new Set<string>();
  const canonical: Attraction[] = [];

  for (const rawAttraction of rawAttractions) {
    if (EXCLUDED_LEGACY_IDS.has(rawAttraction.id)) continue;

    const attraction = enrichAttractionForRag(rawAttraction);

    if (seenIds.has(attraction.id)) {
      throw new Error(`Duplicate canonical attraction id: ${attraction.id}`);
    }

    seenIds.add(attraction.id);
    canonical.push(attraction);
  }

  return canonical;
}

/**
 * Full text inserted into knowledge_chunks.content.
 * Russian sections lead the document because PostgreSQL Russian FTS is primary;
 * English and aliases remain available to embeddings and ILIKE fallback.
 */
export function buildAttractionRagText(attraction: Attraction): string {
  const lines = [
    `Название: ${attraction.name}`,
    `Название на английском: ${attraction.nameEn}`,
    attraction.aliases?.length ? `Другие названия: ${attraction.aliases.join("; ")}` : "",
    attraction.aliasesEn?.length ? `English aliases: ${attraction.aliasesEn.join("; ")}` : "",
    `Категория: ${attraction.category}`,
    attraction.subcategory ? `Подкатегория: ${attraction.subcategory}` : "",
    attraction.ragCategory ? `Тематическая группа: ${attraction.ragCategory}` : "",
    `География: ${attraction.city}, ${attraction.region}, Беларусь`,
    `Время на посещение: ${attraction.estimatedTime}`,
    attraction.bestSeason ? `Лучший сезон: ${attraction.bestSeason}` : "",
    attraction.workingHours ? `Режим работы (требует проверки): ${attraction.workingHours}` : "",
    attraction.entryFee !== null ? `Указанная цена (требует проверки): ${attraction.entryFee} BYN` : "",
    `Описание: ${attraction.description}`,
    `English description: ${attraction.descriptionEn}`,
    attraction.tags?.length ? `Теги: ${attraction.tags.join(", ")}` : "",
    `Статус проверки: ${attraction.reviewStatus ?? "approved"}`,
  ];

  return lines.filter(Boolean).join("\n");
}

/**
 * Metadata stored alongside the vector / full-text chunk.
 * It enables SQL prefilters before semantic ranking.
 */
export function buildAttractionRagMetadata(attraction: Attraction) {
  return {
    attractionId: attraction.id,
    category: attraction.category,
    subcategory: attraction.subcategory ?? null,
    ragCategory: attraction.ragCategory ?? null,
    appGroup: attraction.appGroup ?? null,
    city: attraction.city,
    region: attraction.region,
    reviewStatus: attraction.reviewStatus ?? "approved",
    lastVerifiedAt: attraction.lastVerifiedAt ?? null,
  };
}
