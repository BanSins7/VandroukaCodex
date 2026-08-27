import { api } from "@/lib/apiClient";
import { catalogPhotoApiUrl, resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import { haversineKmFromDeparture } from "@/lib/routeGeo";
import type { RoutePlaceInput } from "@/lib/tripLocationRouteSync";
import type { CatalogLocation, CatalogLocale, CatalogNames, LocationCategory } from "@/types/tripLocationsCatalog";
import type { TripGoal } from "@/onboarding/onboardingTypes";
import type { Trip } from "@/store/tripsStore";
import { localizedCatalogFields } from "@/i18n/publicContent";

export type ApiRoutePlace = {
  id: string;
  name: string;
  displayName?: string | null;
  names?: CatalogNames | null;
  nameRu?: string | null;
  nameEn?: string | null;
  nameBe?: string | null;
  nameZh?: string | null;
  description: string;
  category: string;
  sourceCategory?: string | null;
  address?: string | null;
  priceDetails?: string | null;
  contacts?: CatalogLocation["contacts"];
  themeTags?: string[];
  aliases?: string[];
  unescoStatus?: CatalogLocation["unescoStatus"];
  protectedAreaTags?: string[];
  alesyaEnabled?: boolean;
  rating: number | null;
  ratingMeta?: CatalogLocation["ratingMeta"];
  price: number | null;
  duration: string | null;
  durationMinutes?: number | null;
  durationMeta?: CatalogLocation["durationMeta"];
  image: string;
  coordinates: [number, number];
  city?: string | null;
  region?: string | null;
  entryFee?: number | null;
  workingHours?: string | null;
  bestSeason?: string | null;
  hasStoredPhoto?: boolean;
  entryFeeMeta?: CatalogLocation["entryFeeMeta"];
  workingHoursMeta?: CatalogLocation["workingHoursMeta"];
  descriptions?: CatalogNames | null;
  localeFallbacks?: string[];
  photo?: CatalogLocation["photo"];
  source?: CatalogLocation["source"];
};

const GOAL_TO_CATALOG_CATEGORY: Record<TripGoal, LocationCategory> = {
  culture: "culture",
  castles: "culture",
  nature: "nature",
  gastro: "food",
  active: "entertainment",
  family: "entertainment",
};

function catalogLocale(locale: string): CatalogLocale {
  if (locale.startsWith("en")) return "en";
  if (locale.startsWith("be")) return "be";
  if (locale.startsWith("zh")) return "zh";
  return "ru";
}

function isSlugLike(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(value.trim());
}

export function humanizeCatalogSlug(value: string): string {
  const clean = value
    .trim()
    .replace(/-+(minsk|brest|vitebsk|gomel|grodno|mogilev)(?:skaya)?-oblast$/i, "")
    .replace(/-+minsk-city$/i, "")
    .replace(/-+belarus$/i, "");

  const words = clean
    .split("-")
    .filter(Boolean)
    .filter((word) => !["oblast", "city", "rayon", "district"].includes(word.toLowerCase()));

  while (words.length > 2) {
    const first = words[0]?.toLowerCase();
    const last = words[words.length - 1]?.toLowerCase();
    if (!first || first !== last) break;
    words.pop();
  }

  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .trim() || value;
}


export function catalogCleanName(value: string | null | undefined, fallbackId?: string): string {
  const candidate = value?.trim();
  if (candidate && !isSlugLike(candidate)) return candidate;
  if (fallbackId?.trim()) return humanizeCatalogSlug(fallbackId);
  return candidate ? humanizeCatalogSlug(candidate) : "";
}

export function catalogDisplayName(place: CatalogLocation, locale: string): string {
  const generatedTranslation = localizedCatalogFields(place.id, locale);
  if (generatedTranslation.name) {
    return catalogCleanName(generatedTranslation.name, place.id);
  }
  const lang = catalogLocale(locale);
  const localized =
    place.names?.[lang] ||
    (lang === "ru" ? place.nameRu : null) ||
    (lang === "en" ? place.nameEn : null) ||
    (lang === "be" ? place.nameBe : null) ||
    (lang === "zh" ? place.nameZh : null) ||
    place.displayName ||
    place.nameEn ||
    place.nameRu ||
    place.name;

  return catalogCleanName(localized, place.id);
}

export function catalogDescription(place: CatalogLocation, locale: string): string {
  const lang = catalogLocale(locale);
  return String(
    localizedCatalogFields(place.id, locale).description ?? place.descriptions?.[lang] ?? place.description,
  );
}

export function catalogCategoryLabel(place: CatalogLocation): string {
  return (place.sourceCategory || place.category).toUpperCase();
}

export function apiRoutePlaceToCatalog(place: ApiRoutePlace): CatalogLocation {
  const hasStoredPhoto =
    place.hasStoredPhoto ||
    Boolean(place.image?.includes("/photo.webp"));

  return {
    id: place.id,
    nameKey: place.id,
    name: catalogCleanName(place.name, place.id),
    displayName: place.displayName ?? undefined,
    names: place.names ?? undefined,
    descriptionKey: place.id,
    description: place.description,
    category: normalizeCatalogCategory(place.category),
    rating: place.rating,
    ratingMeta: place.ratingMeta,
    price: place.price,
    duration: place.duration,
    durationMinutes: place.durationMinutes,
    durationMeta: place.durationMeta,
    image: hasStoredPhoto ? catalogPhotoApiUrl(place.id) : place.image,
    hasStoredPhoto,
    coordinates: place.coordinates,
    city: place.city ?? undefined,
    region: place.region ?? undefined,
    sourceCategory: place.sourceCategory ?? undefined,
    address: place.address ?? undefined,
    priceDetails: place.priceDetails ?? undefined,
    contacts: place.contacts,
    themeTags: place.themeTags,
    aliases: place.aliases,
    unescoStatus: place.unescoStatus ?? null,
    protectedAreaTags: place.protectedAreaTags,
    alesyaEnabled: place.alesyaEnabled,
    entryFee: place.entryFee ?? undefined,
    entryFeeMeta: place.entryFeeMeta,
    workingHours: place.workingHours ?? undefined,
    workingHoursMeta: place.workingHoursMeta,
    bestSeason: place.bestSeason ?? undefined,
    nameRu: place.nameRu ?? place.names?.ru ?? undefined,
    nameEn: place.nameEn ?? place.names?.en ?? undefined,
    nameBe: place.nameBe ?? place.names?.be ?? undefined,
    nameZh: place.nameZh ?? place.names?.zh ?? undefined,
    descriptions: place.descriptions ?? undefined,
    localeFallbacks: place.localeFallbacks,
    photo: place.photo,
    source: place.source,
  };
}

function normalizeCatalogCategory(value: string): Exclude<LocationCategory, "all"> {
  if (value === "food" || value === "nature" || value === "entertainment" || value === "culture") {
    return value;
  }
  return "culture";
}

export function catalogToRoutePlaceInput(
  place: CatalogLocation,
  locale = "ru",
): RoutePlaceInput {
  return {
    id: place.id,
    name: catalogDisplayName(place, locale),
    description: catalogDescription(place, locale),
    coordinates: place.coordinates,
    image: resolveCatalogImageSrc(place),
    city: place.city,
    region: place.region,
  };
}

export async function fetchCatalogLocationsByIds(ids: string[]): Promise<CatalogLocation[]> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))].slice(0, 80);
  if (unique.length === 0) return [];

  const params = new URLSearchParams();
  params.set("ids", unique.join(","));
  params.set("limit", String(unique.length));

  const res = await api.get<{ items?: CatalogLocation[] }>(
    `/locations/catalog?${params.toString()}`,
    { skipAuth: true },
  );

  const byId = new Map((res.items ?? []).map((item) => [item.id, item]));
  return unique.flatMap((id) => {
    const place = byId.get(id);
    return place ? [place] : [];
  });
}

export async function fetchCatalogSuggestionsForGoal(
  goal: TripGoal,
  limit = 6,
  departure?: { lat?: number; lng?: number },
): Promise<CatalogLocation[]> {
  const category = GOAL_TO_CATALOG_CATEGORY[goal] ?? "culture";
  const params = new URLSearchParams();
  params.set("category", category);
  params.set("limit", String(Math.min(limit * 4, 48)));
  params.set("page", "1");

  const res = await api.get<{ items?: CatalogLocation[] }>(
    `/locations/catalog?${params.toString()}`,
    { skipAuth: true },
  );

  const items = res.items ?? [];
  if (!departure?.lat && !departure?.lng) {
    return items.slice(0, limit);
  }

  return [...items]
    .sort(
      (a, b) =>
        haversineKmFromDeparture(departure, a.coordinates) -
        haversineKmFromDeparture(departure, b.coordinates),
    )
    .slice(0, limit);
}

/**
 * Fetch lodging candidates from the canonical project catalog near a coordinate.
 * No external Overpass dependency is used.
 */
export async function fetchCatalogLodgingNear(
  coordinates: [number, number],
  limit = 12,
): Promise<CatalogLocation[]> {
  const params = new URLSearchParams();
  params.set("kind", "lodging");
  params.set("limit", String(Math.min(limit * 4, 48)));
  params.set("page", "1");

  const res = await api.get<{ items?: CatalogLocation[] }>(
    `/locations/catalog?${params.toString()}`,
    { skipAuth: true },
  );

  const items = res.items ?? [];
  return [...items]
    .sort(
      (a, b) =>
        haversineKmFromDeparture(
          { lat: coordinates[0], lng: coordinates[1] },
          a.coordinates,
        ) -
        haversineKmFromDeparture(
          { lat: coordinates[0], lng: coordinates[1] },
          b.coordinates,
        ),
    )
    .slice(0, limit);
}

/**
 * Fetch catalog food places near a coordinate, sorted by distance and capped.
 * Used by the onboarding service-stop resolver to attach a real restaurant
 * (with actual name from the project database) to each tour attraction.
 */
export async function fetchCatalogFoodNear(
  coordinates: [number, number],
  limit = 12,
): Promise<CatalogLocation[]> {
  const params = new URLSearchParams();
  params.set("category", "food");
  params.set("limit", String(Math.min(limit * 4, 48)));
  params.set("page", "1");
  params.set("withPhoto", "1");

  const res = await api.get<{ items?: CatalogLocation[] }>(
    `/locations/catalog?${params.toString()}`,
    { skipAuth: true },
  );

  const items = res.items ?? [];
  return [...items]
    .sort(
      (a, b) =>
        haversineKmFromDeparture(
          { lat: coordinates[0], lng: coordinates[1] },
          a.coordinates,
        ) -
        haversineKmFromDeparture(
          { lat: coordinates[0], lng: coordinates[1] },
          b.coordinates,
        ),
    )
    .slice(0, limit);
}

export function buildRoutePointsFromCatalog(
  places: CatalogLocation[],
  locale = "ru",
): Trip["routePoints"] {
  return places.map((place) => ({
    id: place.id,
    name: catalogDisplayName(place, locale),
    coordinates: place.coordinates,
    description: place.description,
    estimatedTime: place.duration ?? undefined,
  }));
}
