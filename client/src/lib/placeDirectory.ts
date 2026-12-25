/**
 * Names and details of route places by id. The published catalog is asked
 * first; ids of the first route planner, which old trips still contain, come
 * from the legacy list. Both live in the database.
 */
import { api } from "@/lib/apiClient";
import { catalogLanguage, type CatalogLanguage } from "@/lib/catalogLocalization";
import { catalogCleanName, catalogDisplayName, fetchCatalogLocationsByIds } from "@/lib/catalogLocations";

type Localized = Partial<Record<CatalogLanguage, string>>;

export type LegacyPlace = {
  id: string;
  names: Localized;
  descriptions: Localized;
  visitTimes: Localized;
  category: string;
  coordinates: [number, number];
  image: string;
};

export function localizedText(texts: Localized, locale: string): string {
  return texts[catalogLanguage(locale)] || texts.ru || "";
}

export async function fetchLegacyPlaces(ids: string[]): Promise<LegacyPlace[]> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 80);
  if (unique.length === 0) return [];
  const params = new URLSearchParams({ ids: unique.join(",") });
  const response = await api.get<{ items?: LegacyPlace[] }>(`/locations/catalog/legacy?${params}`, { skipAuth: true });
  return response.items ?? [];
}

/** Resolved ids; `null` marks an id that neither list knows. */
const nameOf = new Map<string, ((locale: string) => string) | null>();

/** Loads the names once per id. A failed request is retried by the next call. */
export async function loadPlaceNames(ids: string[]): Promise<void> {
  const unknown = [...new Set(ids)].filter((id) => id && !nameOf.has(id)).slice(0, 80);
  if (unknown.length === 0) return;

  const catalog = await fetchCatalogLocationsByIds(unknown);
  for (const place of catalog) nameOf.set(place.id, (locale) => catalogDisplayName(place, locale));

  const missing = unknown.filter((id) => !nameOf.has(id));
  if (missing.length === 0) return;
  const legacy = await fetchLegacyPlaces(missing);
  for (const place of legacy) nameOf.set(place.id, (locale) => localizedText(place.names, locale));
  for (const id of missing) if (!nameOf.has(id)) nameOf.set(id, null);
}

/** The place's name, or a readable form of the id until its name is loaded. */
export function placeName(id: string, locale: string): string {
  return nameOf.get(id)?.(locale) || catalogCleanName(id, id);
}
