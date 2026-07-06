export type LocationCategory = "all" | "culture" | "food" | "nature" | "entertainment";
export type CatalogLocale = "ru" | "en" | "be" | "zh";
export type CatalogNames = Partial<Record<CatalogLocale, string>>;

export interface CatalogLocation {
  id: string;
  nameKey: string;
  name: string;
  displayName?: string;
  names?: CatalogNames;
  descriptionKey: string;
  description: string;
  category: Exclude<LocationCategory, "all">;
  rating: number;
  priceKey?: string;
  price: string;
  durationKey?: string;
  duration: string;
  image: string;
  hasStoredPhoto?: boolean;
  coordinates: [number, number];
  city?: string;
  region?: string;
  sourceCategory?: string;
  entryFee?: number;
  workingHours?: string;
  bestSeason?: string;
  nameRu?: string;
  nameEn?: string;
  nameBe?: string;
  nameZh?: string;
}

export const LOCATION_CATEGORIES: { id: LocationCategory; labelKey: string }[] = [
  { id: "all", labelKey: "tripWorkspace.locations.filters.all" },
  { id: "culture", labelKey: "tripWorkspace.locations.filters.culture" },
  { id: "food", labelKey: "tripWorkspace.locations.filters.food" },
  { id: "nature", labelKey: "tripWorkspace.locations.filters.nature" },
  { id: "entertainment", labelKey: "tripWorkspace.locations.filters.entertainment" },
];
