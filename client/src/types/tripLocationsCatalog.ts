export type LocationCategory = "all" | "sightseeing" | "unesco" | "culture" | "food" | "nature" | "lodging" | "activities" | "entertainment";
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
  category: string;
  rating: number | null;
  ratingMeta?: { scale: number; count: number; verifiedAt?: string | null } | null;
  priceKey?: string;
  price: number | null;
  entryFeeMeta?: { sourceUrl?: string | null; verifiedAt?: string | null; stale: boolean } | null;
  durationKey?: string;
  duration: string | null;
  durationMinutes?: number | null;
  durationMeta?: { source: string; verifiedAt?: string | null } | null;
  image?: string;
  hasStoredPhoto?: boolean;
  coordinates: [number, number];
  city?: string;
  region?: string;
  sourceCategory?: string;
  address?: string;
  priceDetails?: string;
  contacts?: { website?: string | null; email?: string | null; phone?: string | null };
  themeTags?: string[];
  aliases?: string[];
  unescoStatus?: "world-heritage" | "tentative" | "intangible" | null;
  protectedAreaTags?: string[];
  alesyaEnabled?: boolean;
  entryFee?: number | null;
  workingHours?: string | null;
  workingHoursMeta?: { verifiedAt?: string | null; stale: boolean } | null;
  bestSeason?: string;
  nameRu?: string;
  nameEn?: string;
  nameBe?: string;
  nameZh?: string;
  descriptions?: CatalogNames;
  localeFallbacks?: string[];
  photo?: { attribution: string; license: string; licenseUrl?: string | null; sourceUrl?: string | null; verifiedAt?: string | null } | null;
  source?: { verifiedAt?: string | null; stale: boolean };
}

export const LOCATION_CATEGORIES: { id: LocationCategory; labelKey: string }[] = [
  { id: "all", labelKey: "tripWorkspace.locations.filters.all" },
  { id: "sightseeing", labelKey: "tripWorkspace.locations.filters.sightseeing" },
  { id: "unesco", labelKey: "tripWorkspace.locations.filters.unesco" },
  { id: "culture", labelKey: "tripWorkspace.locations.filters.culture" },
  { id: "food", labelKey: "tripWorkspace.locations.filters.food" },
  { id: "nature", labelKey: "tripWorkspace.locations.filters.nature" },
  { id: "lodging", labelKey: "tripWorkspace.locations.filters.lodging" },
  { id: "activities", labelKey: "tripWorkspace.cards.activities" },
  { id: "entertainment", labelKey: "tripWorkspace.locations.filters.entertainment" },
];
