import { Activity, TravelGroup, User } from "./types";
import { TOP_BELARUS_ATTRACTIONS, IMAGE_METADATA } from "./constants/attractions";
import { normalizeLatLng } from "./lib/coordinates";

/** Colors for route markers and route point indicators (cycled by index). */
export const ROUTE_COLORS = [
  "#0ea5e9", "#6366f1", "#10b981", "#f59e0b",
  "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6",
];

export const BELARUS_CITIES = [
  "Минск", "Гродно", "Брест", "Гомель", "Витебск", "Могилев", "Несвиж", "Мир",
  "Полоцк", "Нарочь", "Браслав", "Лида", "Каменюки", "Туров", "Слуцк", "Заславль", "Хатынь", "Дудутки"
];

// Map category from attractions DB to Activity categories
function mapCategory(cat: string): Activity["category"] {
  if (cat === "castle" || cat === "religious" || cat === "museum" || cat === "memorial" || cat === "city") return "culture";
  if (cat === "nature") return "nature";
  return "other";
}

export const SAMPLE_USERS: User[] = [
  { id: "1", name: "Александр", email: "alex@example.com", avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Alex", color: "#4A90E2" },
  { id: "2", name: "Марина", email: "marina@example.com", avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Marina", color: "#6C63FF" },
  { id: "3", name: "Иван", email: "ivan@example.com", avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Ivan", color: "#50C878" },
];

export const SAMPLE_GROUPS: TravelGroup[] = [
  {
    id: "g1",
    name: "Выходные в Гродно",
    destination: "Гродно",
    coverImage: "https://images.unsplash.com/photo-1555881400-74d7acaacd8b?auto=format&fit=crop&q=80&w=800",
    members: [SAMPLE_USERS[0], SAMPLE_USERS[1]],
    progress: 65,
    budget: 1200,
    startDate: "2024-06-15",
    endDate: "2024-06-17",
  },
  {
    id: "g2",
    name: "Экспедиция в Полесье",
    destination: "Пинск",
    coverImage: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&q=80&w=800",
    members: [SAMPLE_USERS[0], SAMPLE_USERS[2]],
    progress: 30,
    budget: 800,
    startDate: "2024-07-01",
    endDate: "2024-07-05",
  }
];

// Activities generated from TOP_BELARUS_ATTRACTIONS database (20 real places)
export const SAMPLE_ACTIVITIES: Activity[] = TOP_BELARUS_ATTRACTIONS.map((attr) => {
  const meta = IMAGE_METADATA[attr.id];
  return {
    id: attr.id,
    name: attr.name,
    category: mapCategory(attr.category),
    price: attr.entryFee ?? 0,
    rating: attr.rating,
    image: attr.image,
    description: attr.description,
    coordinates: normalizeLatLng(attr.coordinates),
    duration: attr.estimatedTime,
    city: attr.city,
    region: attr.region,
    imageSource: meta?.imageSource,
    imageVerified: meta?.imageVerified,
    imageConfidence: meta?.imageConfidence,
    imageNeedsReview: meta?.imageNeedsReview,
    subcategory: attr.category,
  };
});
