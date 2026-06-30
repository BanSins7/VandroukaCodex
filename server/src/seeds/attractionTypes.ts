export type FoodCategory =
  | "restaurant"
  | "cafe"
  | "market"
  | "food-workshop"
  | "farm-tasting";

export type EntertainmentCategory =
  | "zoo"
  | "circus"
  | "children-railway"
  | "active-recreation"
  | "theatre"
  | "water-park"
  | "interactive-museum"
  | "karting";

export interface Attraction {
  id: string;
  sourceIndex?: number;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  coordinates: [number, number]; // [lat, lng]
  category:
    | "castle"
    | "palace"
    | "church"
    | "nature"
    | "museum"
    | "fortress"
    | "industrial"
    | "estate"
    | FoodCategory
    | EntertainmentCategory;
  city: string;
  region: string;
  country?: string;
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
}
