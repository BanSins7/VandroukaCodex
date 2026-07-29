import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SOURCE = path.join(ROOT, "PLACES_400_VERIFIED.md");
const OUT = path.join(ROOT, "client", "src", "constants", "attractions.ts");
const LOCALIZED_CONTENT = path.join(ROOT, "client", "src", "i18n", "publicContent.json");
const IMAGE_OVERRIDES_PATH = path.join(ROOT, "client", "scripts", "place-image-overrides.json");
const IMAGE_OVERRIDES = fs.existsSync(IMAGE_OVERRIDES_PATH)
  ? JSON.parse(fs.readFileSync(IMAGE_OVERRIDES_PATH, "utf8"))
  : {};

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

const DEFAULTS = {
  entryFee: null,
  estimatedTime: {
    castle: "1-2 часа",
    palace: "1-2 часа",
    church: "30-60 минут",
    nature: "2-4 часа",
    museum: "1-2 часа",
    fortress: "1-2 часа",
    industrial: "1 час",
    estate: "1-2 часа",
  },
  workingHours: "Уточнять перед поездкой",
  bestSeason: {
    nature: "Май-Сентябрь",
    castle: "Май-Октябрь",
    palace: "Май-Октябрь",
    fortress: "Май-Октябрь",
    estate: "Май-Октябрь",
    church: "Круглый год",
    museum: "Круглый год",
    industrial: "Круглый год",
  },
};

const translitMap = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i",
  й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t",
  у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "",
  э: "e", ю: "yu", я: "ya", і: "i", ў: "u", ґ: "g", є: "e", ї: "i",
};

function slugify(...parts) {
  const raw = parts.filter(Boolean).join(" ").toLowerCase();
  return raw
    .split("")
    .map((ch) => translitMap[ch] ?? ch)
    .join("")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function splitMarkdownRow(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
  return trimmed
    .slice(1, -1)
    .split("|")
    .map((cell) => cell.trim());
}

function extractUrl(markdown) {
  const match = markdown.match(/\]\(([^)]+)\)/);
  return match ? match[1] : markdown;
}

function imageUrlFromSource(url) {
  if (!url) return "";
  if (url.includes("Special:FilePath/")) return url;
  if (url.includes("images.unsplash.com/")) return url;
  if (url.includes("upload.wikimedia.org/")) return url;
  return "";
}

function descriptionFor(place) {
  const location = [place.city, place.region].filter(Boolean).join(", ");
  return `${place.name} — достопримечательность Беларуси${location ? ` в населённом пункте ${location}` : ""}.`;
}

function parse() {
  const text = fs.readFileSync(SOURCE, "utf8");
  const rows = text
    .split(/\r?\n/)
    .map(splitMarkdownRow)
    .filter((row) => row && /^\d+$/.test(row[0]));

  const seenIds = new Map();
  return rows.map((row) => {
    const [
      sourceIndex,
      name,
      nameEnRaw,
      coordinatesRaw,
      city,
      region,
      categoryRaw,
      ratingRaw,
      imageRaw,
    ] = row;
    const [latRaw, lngRaw] = coordinatesRaw.split(",").map((x) => Number(x.trim()));
    const category = ALLOWED_CATEGORIES.has(categoryRaw) ? categoryRaw : "museum";
    const sourceImageUrl = extractUrl(imageRaw);
    const baseId = slugify(nameEnRaw && nameEnRaw !== name ? nameEnRaw : name, city, region) || `place-${sourceIndex}`;
    const count = seenIds.get(baseId) ?? 0;
    seenIds.set(baseId, count + 1);
    const id = count === 0 ? baseId : `${baseId}-${count + 1}`;

    const imageOverride = IMAGE_OVERRIDES[id] ?? {};

    const place = {
      id,
      sourceIndex: Number(sourceIndex),
      name,
      nameEn: nameEnRaw || name,
      coordinates: [latRaw, lngRaw],
      category,
      city,
      region,
      rating: Number(ratingRaw),
      sourceImageUrl,
      image: imageOverride.image ?? imageUrlFromSource(sourceImageUrl),
      imageTitle: imageOverride.imageTitle,
      imageSource: imageOverride.imageSource,
      imageSearchQuery: imageOverride.imageSearchQuery,
    };

    return {
      ...place,
      description: descriptionFor(place),
      descriptionEn: `${place.nameEn || place.name} is a Belarusian attraction in ${[place.city, place.region].filter(Boolean).join(", ")}.`,
      country: "Беларусь",
      entryFee: DEFAULTS.entryFee,
      estimatedTime: DEFAULTS.estimatedTime[category],
      workingHours: DEFAULTS.workingHours,
      bestSeason: DEFAULTS.bestSeason[category],
      verified: true,
    };
  });
}

function q(value) {
  return JSON.stringify(value);
}

function render(places) {
  const body = places
    .map((a) => `  {
    id: ${q(a.id)},
    sourceIndex: ${a.sourceIndex},
    name: ${q(a.name)},
    nameEn: ${q(a.nameEn)},
    description: ${q(a.description)},
    descriptionEn: ${q(a.descriptionEn)},
    coordinates: [${a.coordinates[0]}, ${a.coordinates[1]}],
    category: ${q(a.category)},
    city: ${q(a.city)},
    region: ${q(a.region)},
    country: ${q(a.country)},
    rating: ${a.rating},
    estimatedTime: ${q(a.estimatedTime)},
    entryFee: null,
    image: ${q(a.image)},
    sourceImageUrl: ${q(a.sourceImageUrl)},
    imageTitle: ${q(a.imageTitle ?? "")},
    imageSource: ${q(a.imageSource ?? "")},
    imageSearchQuery: ${q(a.imageSearchQuery ?? "")},
    workingHours: ${q(a.workingHours)},
    bestSeason: ${q(a.bestSeason)},
    verified: true,
  }`)
    .join(",\n");

  return `// Generated by scripts/convert-places-400.mjs from ../../PLACES_400_VERIFIED.md.
// Do not edit generated attraction entries by hand.

export interface Attraction {
  id: string;
  sourceIndex?: number;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  coordinates: [number, number]; // [lat, lng]
  category: 'castle' | 'palace' | 'church' | 'nature' | 'museum' | 'fortress' | 'industrial' | 'estate';
  city: string;
  region: string;
  country?: string;
  rating: number;
  estimatedTime: string; // Time to visit
  entryFee: number | null; // BYN
  image: string;
  sourceImageUrl?: string;
  imageTitle?: string;
  imageSource?: string;
  imageSearchQuery?: string;
  workingHours?: string;
  bestSeason?: string;
  verified?: boolean;
}

export const TOP_BELARUS_ATTRACTIONS: Attraction[] = [
${body},
];

// Helper functions
export function getAttractionsByCategory(category: Attraction['category']): Attraction[] {
  return TOP_BELARUS_ATTRACTIONS.filter(a => a.category === category);
}

export function getAttractionsByRegion(region: string): Attraction[] {
  return TOP_BELARUS_ATTRACTIONS.filter(a => a.region === region);
}

export function getAttractionById(id: string): Attraction | undefined {
  return TOP_BELARUS_ATTRACTIONS.find(a => a.id === id);
}

export function searchAttractions(query: string): Attraction[] {
  const lowerQuery = query.toLowerCase();
  return TOP_BELARUS_ATTRACTIONS.filter(
    a =>
      a.name.toLowerCase().includes(lowerQuery) ||
      a.nameEn.toLowerCase().includes(lowerQuery) ||
      a.city.toLowerCase().includes(lowerQuery) ||
      a.region.toLowerCase().includes(lowerQuery) ||
      a.description.toLowerCase().includes(lowerQuery)
  );
}

export function calculateAttractionsBudget(attractionIds: string[]): number {
  return attractionIds.reduce((total, id) => {
    const attraction = getAttractionById(id);
    return total + (attraction?.entryFee || 0);
  }, 0);
}
`;
}

const places = parse();
fs.writeFileSync(OUT, render(places), "utf8");

if (fs.existsSync(LOCALIZED_CONTENT)) {
  const translations = JSON.parse(fs.readFileSync(LOCALIZED_CONTENT, "utf8"));
  for (const locale of ["ru", "be", "en", "zh"]) {
    const localizedIds = new Set(Object.keys(translations[locale]?.attractions ?? {}));
    const missing = places.filter((place) => !localizedIds.has(place.id));
    if (missing.length > 0) {
      throw new Error(
        `${locale} attraction translations are stale: ${missing.length} stable IDs are missing. Run scripts/generate-public-content-locales.ts.`,
      );
    }
  }
}

const missingImages = places.filter((p) => !p.image).length;
console.log(`Parsed ${places.length} places`);
console.log(`Wrote ${path.relative(ROOT, OUT)}`);
console.log(`Missing direct images: ${missingImages}`);
