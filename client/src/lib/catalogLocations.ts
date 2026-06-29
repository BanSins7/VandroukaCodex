import { api } from "@/lib/apiClient";
import { catalogPhotoApiUrl, resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import type { RoutePlaceInput } from "@/lib/tripLocationRouteSync";
import type { CatalogLocation, LocationCategory } from "@/types/tripLocationsCatalog";
import type { TripGoal } from "@/onboarding/onboardingTypes";
import type { Trip } from "@/store/tripsStore";

export type ApiRoutePlace = {
  id: string;
  name: string;
  nameEn?: string | null;
  description: string;
  category: string;
  sourceCategory?: string | null;
  rating: number;
  price: string;
  duration: string;
  image: string;
  coordinates: [number, number];
  city?: string | null;
  region?: string | null;
  entryFee?: number | null;
  workingHours?: string | null;
  bestSeason?: string | null;
  hasStoredPhoto?: boolean;
};

const GOAL_TO_CATALOG_CATEGORY: Record<TripGoal, LocationCategory> = {
  culture: "culture",
  castles: "culture",
  nature: "nature",
  gastro: "food",
  active: "entertainment",
  family: "entertainment",
};

export function catalogDisplayName(place: CatalogLocation, locale: string): string {
  return locale.startsWith("en") ? place.nameEn || place.name : place.name;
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
    name: place.name,
    descriptionKey: place.id,
    description: place.description,
    category: normalizeCatalogCategory(place.category),
    rating: place.rating,
    price: place.price,
    duration: place.duration,
    image: hasStoredPhoto ? catalogPhotoApiUrl(place.id) : place.image,
    hasStoredPhoto,
    coordinates: place.coordinates,
    city: place.city ?? undefined,
    region: place.region ?? undefined,
    sourceCategory: place.sourceCategory ?? undefined,
    entryFee: place.entryFee ?? undefined,
    workingHours: place.workingHours ?? undefined,
    bestSeason: place.bestSeason ?? undefined,
    nameEn: place.nameEn ?? undefined,
  };
}

function normalizeCatalogCategory(value: string): Exclude<LocationCategory, "all"> {
  if (value === "food" || value === "nature" || value === "entertainment" || value === "culture") {
    return value;
  }
  return "culture";
}

export function catalogToRoutePlaceInput(place: CatalogLocation): RoutePlaceInput {
  return {
    id: place.id,
    name: place.name,
    description: place.description,
    coordinates: place.coordinates,
    image: resolveCatalogImageSrc(place),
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
): Promise<CatalogLocation[]> {
  const category = GOAL_TO_CATALOG_CATEGORY[goal] ?? "culture";
  const params = new URLSearchParams();
  params.set("category", category);
  params.set("limit", String(limit));
  params.set("page", "1");

  const res = await api.get<{ items?: CatalogLocation[] }>(
    `/locations/catalog?${params.toString()}`,
    { skipAuth: true },
  );

  return res.items ?? [];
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
    estimatedTime: place.duration,
  }));
}
