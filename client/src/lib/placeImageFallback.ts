const CATEGORY_IMAGES: Record<string, string> = {
  museum: "https://images.unsplash.com/photo-1566127444979-b3d2b654e3d7?auto=format&fit=crop&w=900&q=85",
  nature: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=900&q=85",
  church: "https://images.unsplash.com/photo-1484820540004-14229fe36ca4?auto=format&fit=crop&w=900&q=85",
  castle: "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=900&q=85",
  palace: "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=900&q=85",
  estate: "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=900&q=85",
  fortress: "https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=900&q=85",
  industrial: "https://images.unsplash.com/photo-1578496480240-32e3ae2fad83?auto=format&fit=crop&w=900&q=85",
};

const TRAVEL_IMAGES = [
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=900&q=85",
  "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=85",
];

function hashSeed(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function defaultTripCoverImage(seed = "trip"): string {
  return TRAVEL_IMAGES[hashSeed(seed) % TRAVEL_IMAGES.length]!;
}

export function resolvePlaceImage(input: {
  image?: string | null;
  name: string;
  category?: string | null;
  id?: string;
}): string {
  if (input.image?.trim()) return input.image.trim();

  const category = input.category?.trim().toLowerCase();
  if (category && CATEGORY_IMAGES[category]) {
    return CATEGORY_IMAGES[category]!;
  }

  return defaultTripCoverImage(input.id ?? input.name);
}
