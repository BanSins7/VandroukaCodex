/**
 * server/src/seeds/attractionTypes.ts
 *
 * Backward-compatible attraction schema plus RAG taxonomy fields.
 */

export type FoodCategory =
  | "restaurant"
  | "cafe"
  | "market"
  | "food-workshop"
  | "food-production-tour"
  | "farm-tasting"
  | "beverage-museum"
  | "beverage-production-tour";

export type EntertainmentCategory =
  | "zoo"
  | "circus"
  | "children-railway"
  | "active-recreation"
  | "theatre"
  | "water-park"
  | "interactive-museum"
  | "karting";

export type AttractionCategory =
  | "castle"
  | "palace"
  | "church"
  | "nature"
  | "museum"
  | "fortress"
  | "industrial"
  | "estate"
  | "memorial"
  | FoodCategory
  | EntertainmentCategory;

export type AppGroup = "culture" | "nature" | "food" | "entertainment";

export type PopularityTier = "iconic" | "well-known" | "regional" | "niche";

export type RagCategory =
  | "heritage"
  | "religious"
  | "nature"
  | "military"
  | "memorial"
  | "industrial"
  | "food"
  | "entertainment";

export type ReviewStatus = "approved" | "needs-review" | "merged" | "rejected";

export interface Attraction {
  id: string;
  sourceIndex?: number;

  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;

  /** [latitude, longitude] */
  coordinates: [number, number];

  category: AttractionCategory;
  city: string;
  region: string;
  country?: string;

  /** Editorial score. Do not treat this as a third-party review score. */
  rating: number;
  estimatedTime: string;
  entryFee: number | null;

  image: string;
  sourceImageUrl?: string;
  imageTitle?: string;
  imageSource?: string;
  imageSearchQuery?: string;

  workingHours?: string;
  bestSeason?: string;
  verified?: boolean;

  appGroup?: AppGroup;
  popularityTier?: PopularityTier;

  subcategory?: string;
  tags?: string[];
  aliases?: string[];
  aliasesEn?: string[];
  ragCategory?: RagCategory;
  reviewStatus?: ReviewStatus;
  lastVerifiedAt?: string;

  /** Provenance for literal recovered canonical snapshots. */
  sourceRecovery?: string;
  sourceBatch?: number;
}

export type AttractionWithAppGrouping = Attraction & {
  appGroup: AppGroup;
  popularityTier: PopularityTier;
};

export type FoodAttraction = Attraction & {
  category: FoodCategory;
  appGroup: "food";
  popularityTier: PopularityTier;
};

export type EntertainmentAttraction = Attraction & {
  category: EntertainmentCategory;
  appGroup: "entertainment";
  popularityTier: PopularityTier;
};
