import type { LucideIcon } from "lucide-react";
import {
  MessageSquare,
  Map as MapIcon,
  Compass,
  Receipt,
  Settings as SettingsIcon,
  Users,
  BookOpen,
  Bookmark,
  CalendarDays,
} from "lucide-react";

export type RouteId =
  | "chat"
  | "planner"
  | "map"
  | "estimates"
  | "groups"
  | "events"
  | "blog"
  | "saved"
  | "settings";

export interface NavItem {
  id: RouteId;
  label: string;
  icon: LucideIcon;
  primary: boolean;
  hint?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "chat",      label: "nav.alesya",    icon: MessageSquare, primary: true  },
  { id: "planner",   label: "nav.planner",   icon: Compass,       primary: true  },
  { id: "map",       label: "nav.map",       icon: MapIcon,       primary: true  },
  { id: "estimates", label: "nav.estimates", icon: Receipt,       primary: true  },
  { id: "groups",    label: "nav.groups",    icon: Users,         primary: true  },
  { id: "events",    label: "nav.events",    icon: CalendarDays,  primary: false },
  { id: "blog",      label: "nav.blog",      icon: BookOpen,      primary: false },
  { id: "saved",     label: "nav.saved",     icon: Bookmark,      primary: false },
  { id: "settings",  label: "nav.settings",  icon: SettingsIcon,  primary: false },
];

export const PRIMARY_NAV = NAV_ITEMS.filter((n) => n.primary);
export const MOBILE_NAV = NAV_ITEMS.filter((n) =>
  ["chat", "groups", "planner"].includes(n.id)
);

/** RouteId → Next.js href */
export const ROUTE_TO_PATH: Record<RouteId, string> = {
  chat:      "/dashboard/chat",
  planner:   "/dashboard/planner",
  map:       "/dashboard/map",
  estimates: "/dashboard/estimates",
  groups:    "/dashboard/groups",
  events:    "/dashboard/events",
  blog:      "/dashboard/blog",
  saved:     "/dashboard/saved",
  settings:  "/dashboard/settings",
};

/** pathname → label для breadcrumb */
export const PATH_TO_LABEL: Record<string, string> = {
  "/dashboard/chat":      "AI-гид",
  "/dashboard/planner":   "Планировщик",
  "/dashboard/map":       "Маршрут",
  "/dashboard/estimates": "Смета",
  "/dashboard/groups":    "Группы",
  "/dashboard/events":    "События",
  "/dashboard/blog":      "Блог",
  "/dashboard/saved":     "Сохранённое",
  "/dashboard/settings":  "Настройки",
};
