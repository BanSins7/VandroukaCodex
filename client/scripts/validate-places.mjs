import { TOP_BELARUS_ATTRACTIONS } from "../src/constants/attractions.ts";

const BELARUS_BOUNDS = {
  minLat: 51,
  maxLat: 57,
  minLng: 23,
  maxLng: 33,
};

const ALLOWED_CATEGORIES = new Set([
  "castle",
  "palace",
  "church",
  "nature",
  "museum",
  "fortress",
  "industrial",
  "estate",
]);

const REQUIRED = [
  "id",
  "name",
  "nameEn",
  "description",
  "descriptionEn",
  "coordinates",
  "category",
  "city",
  "region",
  "rating",
  "estimatedTime",
  "image",
];

function inBelarus(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BELARUS_BOUNDS.minLat &&
    lat <= BELARUS_BOUNDS.maxLat &&
    lng >= BELARUS_BOUNDS.minLng &&
    lng <= BELARUS_BOUNDS.maxLng
  );
}

const duplicateIds = [];
const duplicateNames = [];
const missingRequired = [];
const invalidCoordinates = [];
const swappedCoordinates = [];
const missingCoordinates = [];
const missingImages = [];
const missingImageSources = [];
const unknownCategories = [];

const ids = new Map();
const names = new Map();

for (const place of TOP_BELARUS_ATTRACTIONS) {
  ids.set(place.id, [...(ids.get(place.id) ?? []), place]);
  const nameKey = `${place.name}|${place.city}|${place.region}`.toLowerCase();
  names.set(nameKey, [...(names.get(nameKey) ?? []), place]);

  for (const field of REQUIRED) {
    if (field === "image") continue;
    if (place[field] === undefined || place[field] === null || place[field] === "") {
      missingRequired.push({ id: place.id, field });
    }
  }

  if (!ALLOWED_CATEGORIES.has(place.category)) {
    unknownCategories.push({ id: place.id, category: place.category });
  }

  if (!Array.isArray(place.coordinates) || place.coordinates.length < 2) {
    missingCoordinates.push({ id: place.id });
  } else {
    const [lat, lng] = place.coordinates.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      missingCoordinates.push({ id: place.id });
    } else if (!inBelarus(lat, lng)) {
      invalidCoordinates.push({ id: place.id, lat, lng });
      if (inBelarus(lng, lat)) swappedCoordinates.push({ id: place.id, lat, lng });
    }
  }

  if (!place.image) missingImages.push({ id: place.id, source: place.sourceImageUrl ?? "" });
  if (!place.sourceImageUrl) missingImageSources.push({ id: place.id });
}

for (const [id, values] of ids) {
  if (values.length > 1) duplicateIds.push({ id, count: values.length });
}

for (const [key, values] of names) {
  if (values.length > 1) duplicateNames.push({ key, count: values.length });
}

const result = {
  totalPlaces: TOP_BELARUS_ATTRACTIONS.length,
  duplicateIds,
  duplicateNames,
  missingRequired,
  invalidCoordinates,
  swappedCoordinates,
  missingCoordinates,
  missingImages,
  missingImageSources,
  unknownCategories,
};

console.log(JSON.stringify({
  totalPlaces: result.totalPlaces,
  duplicateIds: duplicateIds.length,
  duplicateNames: duplicateNames.length,
  missingRequired: missingRequired.length,
  invalidCoordinates: invalidCoordinates.length,
  swappedCoordinates: swappedCoordinates.length,
  missingCoordinates: missingCoordinates.length,
  missingImages: missingImages.length,
  missingImageSources: missingImageSources.length,
  unknownCategories: unknownCategories.length,
}, null, 2));

if (
  duplicateIds.length ||
  missingRequired.length ||
  invalidCoordinates.length ||
  swappedCoordinates.length ||
  missingCoordinates.length ||
  unknownCategories.length
) {
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
}
