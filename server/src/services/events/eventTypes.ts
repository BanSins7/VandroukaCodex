// ── Normalized event interface ─────────────────────────────────────────────

export interface ServerEvent {
  id: string;
  source: "minsktourism" | "ticketmaster" | "predicthq" | "cached";
  sourceUrl?: string;
  title: string;
  description?: string;
  shortDescription?: string;
  category: string;
  tags?: string[];
  imageUrl?: string;
  dateStart: string;    // ISO date
  dateEnd?: string;     // ISO date
  time?: string;
  locationName?: string;
  address?: string;
  city: string;
  lat?: number;
  lng?: number;
  price?: string;
  isFree?: boolean;
  externalUrl?: string;
  lastFetchedAt: string;
}

// ── Category label map (for i18n) ──────────────────────────────────────────

export const EVENT_CATEGORIES = [
  "active",
  "event",
  "religious",
  "educational",
  "historical-cultural",
  "ecological",
  "gastronomic",
  "concert",
  "exhibition",
  "festival",
  "excursion",
  "kids",
  "sport",
] as const;

export type EventCategory = (typeof EVENT_CATEGORIES)[number];

// ── API query params ───────────────────────────────────────────────────────

export interface EventsQuery {
  city?: string;
  dateFrom?: string;
  dateTo?: string;
  month?: string;    // YYYY-MM
  category?: string;
  source?: string;
  lang?: string;
}

// ── API response shape ─────────────────────────────────────────────────────

export interface EventsApiResponse {
  events: ServerEvent[];
  source: string;
  cached?: boolean;
  note?: string;
}
