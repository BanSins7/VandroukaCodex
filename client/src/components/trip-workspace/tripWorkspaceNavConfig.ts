import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Calendar,
  MapPin,
  MessageSquare,
  NotebookPen,
  Receipt,
  Route,
  Settings,
} from "lucide-react";
import type { TripWorkspaceSection } from "@/lib/tripAlesyaContext";

export type TripNavKey = TripWorkspaceSection;

export interface TripNavItem {
  key: TripNavKey;
  icon: LucideIcon;
  labelKey: string;
  fallback: string;
  /** URL segment after /dashboard/trip/[tripId]; omit for chat root */
  section?: string;
}

export const TRIP_NAV_ITEMS: TripNavItem[] = [
  { key: "chat", icon: MessageSquare, labelKey: "tripWorkspace.nav.chat", fallback: "Обсуждение" },
  { key: "route", icon: Route, labelKey: "tripWorkspace.nav.route", fallback: "Маршрут", section: "route" },
  { key: "locations", icon: MapPin, labelKey: "tripWorkspace.nav.locations", fallback: "Локации", section: "locations" },
  { key: "budget", icon: Receipt, labelKey: "tripWorkspace.nav.budget", fallback: "Бюджет", section: "budget" },
  { key: "calendar", icon: Calendar, labelKey: "tripWorkspace.nav.calendar", fallback: "Календарь", section: "calendar" },
  { key: "booking", icon: BookOpen, labelKey: "tripWorkspace.nav.booking", fallback: "Бронирование", section: "booking" },
  { key: "notes", icon: NotebookPen, labelKey: "tripWorkspace.nav.notes", fallback: "Заметки", section: "notes" },
  { key: "settings", icon: Settings, labelKey: "tripWorkspace.nav.settings", fallback: "Настройки", section: "settings" },
];

/** Primary tabs shown in the mobile bottom bar */
export const TRIP_MOBILE_TAB_KEYS: TripNavKey[] = ["chat", "route", "locations", "budget"];

/** Sections reachable via the mobile "More" sheet */
export const TRIP_MOBILE_MORE_KEYS: TripNavKey[] = ["calendar", "booking", "notes", "settings"];

export function tripSectionHref(tripId: string, section?: string): string {
  const base = `/dashboard/trip/${tripId}`;
  return section ? `${base}/${section}` : base;
}

export function resolveActiveTripNavKey(normalizedPath: string, tripId: string): TripNavKey {
  for (const item of TRIP_NAV_ITEMS) {
    if (item.section && normalizedPath.endsWith(`/${item.section}`)) return item.key;
  }
  const groupBase = `/dashboard/trip/${tripId}/group`;
  if (normalizedPath.startsWith(groupBase) || normalizedPath === groupBase) return "group";
  return "chat";
}
