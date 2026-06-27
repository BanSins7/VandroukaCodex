import { ALESYA_IMAGES } from "@/mocks/alesyaCardAssets";

export type LocationCategory = "all" | "culture" | "food" | "nature" | "entertainment";

export interface CatalogLocation {
  id: string;
  nameKey: string;
  name: string;
  descriptionKey: string;
  description: string;
  category: Exclude<LocationCategory, "all">;
  rating: number;
  priceKey?: string;
  price: string;
  durationKey?: string;
  duration: string;
  image: string;
  coordinates: [number, number];
}

export const LOCATION_CATEGORIES: { id: LocationCategory; labelKey: string; fallback: string }[] = [
  { id: "all", labelKey: "tripWorkspace.locations.filters.all", fallback: "Все" },
  { id: "culture", labelKey: "tripWorkspace.locations.filters.culture", fallback: "Культура" },
  { id: "food", labelKey: "tripWorkspace.locations.filters.food", fallback: "Еда" },
  { id: "nature", labelKey: "tripWorkspace.locations.filters.nature", fallback: "Природа" },
  { id: "entertainment", labelKey: "tripWorkspace.locations.filters.entertainment", fallback: "Развлечения" },
];

export const CATALOG_LOCATIONS: CatalogLocation[] = [
  {
    id: "mir-castle",
    nameKey: "tripWorkspace.locations.places.mirCastle.name",
    name: "Мирский замок",
    descriptionKey: "tripWorkspace.locations.places.mirCastle.description",
    description: "Средневековый замок, включённый в список UNESCO. Один из символов Беларуси.",
    category: "culture",
    rating: 4.9,
    price: "20 BYN",
    durationKey: "tripWorkspace.locations.places.mirCastle.duration",
    duration: "~3 часа",
    image: ALESYA_IMAGES.castle,
    coordinates: [53.4512, 26.4728],
  },
  {
    id: "nesvizh-palace",
    nameKey: "tripWorkspace.locations.places.nesvizhPalace.name",
    name: "Несвижский дворец",
    descriptionKey: "tripWorkspace.locations.places.nesvizhPalace.description",
    description: "Резиденция Radziwill — великолепный дворцово-парковый ансамбль XVI века.",
    category: "culture",
    rating: 4.8,
    price: "25 BYN",
    durationKey: "tripWorkspace.locations.places.nesvizhPalace.duration",
    duration: "~4 часа",
    image: ALESYA_IMAGES.castle,
    coordinates: [53.2228, 26.6919],
  },
  {
    id: "national-library",
    nameKey: "tripWorkspace.locations.places.nationalLibrary.name",
    name: "Национальная библиотека",
    descriptionKey: "tripWorkspace.locations.places.nationalLibrary.description",
    description: "Архитектурный символ Минска в форме ромбокубооктаэдра с смотровой площадкой.",
    category: "culture",
    rating: 4.6,
    price: "5 BYN",
    durationKey: "tripWorkspace.locations.places.nationalLibrary.duration",
    duration: "~1.5 часа",
    image: ALESYA_IMAGES.minsk,
    coordinates: [53.9314, 27.6465],
  },
  {
    id: "braslav-lakes",
    nameKey: "tripWorkspace.locations.places.braslavLakes.name",
    name: "Браславские озёра",
    descriptionKey: "tripWorkspace.locations.places.braslavLakes.description",
    description: "Национальный парк с десятками озёр, лесами и живописными тропами.",
    category: "nature",
    rating: 4.9,
    priceKey: "tripWorkspace.locations.free",
    price: "Бесплатно",
    durationKey: "tripWorkspace.locations.places.braslavLakes.duration",
    duration: "1–3 дня",
    image: ALESYA_IMAGES.lake,
    coordinates: [55.6417, 27.0464],
  },
  {
    id: "brest-fortress",
    nameKey: "tripWorkspace.locations.places.brestFortress.name",
    name: "Брестская крепость",
    descriptionKey: "tripWorkspace.locations.places.brestFortress.description",
    description: "Мемориальный комплекс и музей под открытым небом с мощной историей.",
    category: "culture",
    rating: 4.8,
    priceKey: "tripWorkspace.locations.free",
    price: "Бесплатно",
    durationKey: "tripWorkspace.locations.places.brestFortress.duration",
    duration: "~3 часа",
    image: ALESYA_IMAGES.forest,
    coordinates: [52.0917, 23.6556],
  },
  {
    id: "zybitskaya",
    nameKey: "tripWorkspace.locations.places.zybitskaya.name",
    name: "ул. Зыбицкая",
    descriptionKey: "tripWorkspace.locations.places.zybitskaya.description",
    description: "Гастрономическая улица Минска с барами, ресторанами и вечерней атмосферой.",
    category: "food",
    rating: 4.7,
    priceKey: "tripWorkspace.locations.free",
    price: "Бесплатно",
    durationKey: "tripWorkspace.locations.places.zybitskaya.duration",
    duration: "~2 часа",
    image: ALESYA_IMAGES.brewery,
    coordinates: [53.9045, 27.5569],
  },
  {
    id: "gorky-park",
    nameKey: "tripWorkspace.locations.places.gorkyPark.name",
    name: "Парк Горького",
    descriptionKey: "tripWorkspace.locations.places.gorkyPark.description",
    description: "Городской парк с аттракционами, набережной и зонами отдыха у реки.",
    category: "entertainment",
    rating: 4.5,
    priceKey: "tripWorkspace.locations.free",
    price: "Бесплатно",
    durationKey: "tripWorkspace.locations.places.gorkyPark.duration",
    duration: "~2 часа",
    image: ALESYA_IMAGES.forest,
    coordinates: [53.9084, 27.5742],
  },
  {
    id: "kamyanitsa",
    nameKey: "tripWorkspace.locations.places.kamyanitsa.name",
    name: "Камяница",
    descriptionKey: "tripWorkspace.locations.places.kamyanitsa.description",
    description: "Легендарный ресторан белорусской кухни в историческом центре Минска.",
    category: "food",
    rating: 4.8,
    price: "35 BYN",
    durationKey: "tripWorkspace.locations.places.kamyanitsa.duration",
    duration: "~1.5 часа",
    image: ALESYA_IMAGES.draniki,
    coordinates: [53.9088, 27.4344],
  },
];
