export type CalendarEventType =
  | "flight"
  | "hotel"
  | "activity"
  | "walk"
  | "route-stop"
  | "restaurant"
  | "fuel"
  | "note"
  | "transport";

export interface CalendarEvent {
  id: string;
  type: CalendarEventType;
  date: string;
  time?: string;
  tagKey: string;
  tagFallback: string;
  titleKey: string;
  titleFallback: string;
  lines: { key: string; fallback: string }[];
  image?: string;
  bookingId?: string | null;
}

export interface CalendarDay {
  date: string;
  isHighlighted?: boolean;
  emptyState?: "noPlans" | "add";
  events: CalendarEvent[];
  alesyaHint?: { key: string; fallback: string };
}
