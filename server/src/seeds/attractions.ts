/**
 * Canonical Belarus catalog facade.
 *
 * The literal 205-POI snapshot lives in attractions.full.ts. Legacy batch files
 * stay in the repo for provenance only and are intentionally not imported here.
 */

export type { Attraction } from "./attractionTypes.js";
export {
  TOP_BELARUS_ATTRACTIONS,
  TOP_BELARUS_ATTRACTIONS_COUNT,
} from "./attractions.full.js";

import type { Attraction } from "./attractionTypes.js";
import { TOP_BELARUS_ATTRACTIONS } from "./attractions.full.js";

export const RAW_BELARUS_ATTRACTIONS: Attraction[] = TOP_BELARUS_ATTRACTIONS;
export const RAW_BELARUS_ATTRACTIONS_COUNT = RAW_BELARUS_ATTRACTIONS.length;

export function getAttractionsByCategory(category: Attraction["category"]): Attraction[] {
  return TOP_BELARUS_ATTRACTIONS.filter((attraction) => attraction.category === category);
}

export function getAttractionsByRegion(region: string): Attraction[] {
  return TOP_BELARUS_ATTRACTIONS.filter((attraction) => attraction.region === region);
}

export function getAttractionById(id: string): Attraction | undefined {
  return TOP_BELARUS_ATTRACTIONS.find((attraction) => attraction.id === id);
}

export function searchAttractions(query: string): Attraction[] {
  const normalizedQuery = query.toLowerCase().trim();
  if (!normalizedQuery) return TOP_BELARUS_ATTRACTIONS;

  return TOP_BELARUS_ATTRACTIONS.filter((attraction) => {
    const searchable = [
      attraction.name,
      attraction.nameEn,
      attraction.description,
      attraction.city,
      attraction.region,
      attraction.category,
      attraction.subcategory,
      attraction.ragCategory,
      ...(attraction.tags ?? []),
      ...(attraction.aliases ?? []),
      ...(attraction.aliasesEn ?? []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchable.includes(normalizedQuery);
  });
}

export function calculateAttractionsBudget(attractionIds: string[]): number {
  return attractionIds.reduce((total, id) => {
    const attraction = getAttractionById(id);
    return total + (attraction?.entryFee ?? 0);
  }, 0);
}
