import type { LucideIcon } from "lucide-react";
import {
  MessageSquare,
  Map as MapIcon,
  Compass,
  Receipt,
  Settings as SettingsIcon,
  Users,
  Plane,
  BookOpen,
  Bookmark,
  CreditCard,
  Calendar as CalendarIcon,
} from "lucide-react";

export type RouteId =
  | "chat"
  | "planner"
  | "map"
  | "estimates"
  | "groups"
  | "booking"
  | "calendar"
  | "blog"
  | "saved"
  | "subscription"
  | "settings";

export interface NavItem {
  id: RouteId;
  label: string;
  icon: LucideIcon;
  primary: boolean;
  hint?: string;
  mobileIcon?: LucideIcon;
  mobileLabel?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: "chat",      label: "nav.alesya",    icon: MessageSquare,  primary: true  },
  { id: "planner",   label: "nav.planner",   icon: Compass,        primary: true  },
  { id: "map",       label: "nav.map",       icon: MapIcon,        primary: true  },
  { id: "estimates", label: "nav.estimates", icon: Receipt,        primary: true  },
  { id: "calendar",  label: "nav.calendar",  icon: CalendarIcon,   primary: true  },
  { id: "booking",   label: "nav.booking",   icon: Plane,          primary: true  },
  { id: "groups",    label: "nav.groups",    icon: Users,          primary: false },
  { id: "blog",      label: "nav.blog",      icon: BookOpen,       primary: false },
  { id: "saved",     label: "nav.saved",     icon: Bookmark,       primary: false },
  { id: "subscription", label: "nav.subscription", icon: CreditCard, primary: false },
  { id: "settings",  label: "nav.settings",  icon: SettingsIcon,   primary: false },
];

export const PRIMARY_NAV = NAV_ITEMS.filter((n) => n.primary);
// Мобильный нижний tabbar: AI-гид, Планировщик, Карта, Группы (с групповым чатом).
// 4 пункта + центральная FAB + кнопка «Ещё» — влезает в tabbar (каждый flex:1).
export const MOBILE_NAV = NAV_ITEMS.filter((n) =>
  ["chat", "planner", "map", "groups"].includes(n.id)
);

/** RouteId → Next.js href */
export const ROUTE_TO_PATH: Record<RouteId, string> = {
  chat:         "/dashboard/chat",
  planner:      "/dashboard/planner",
  map:          "/dashboard/map",
  estimates:    "/dashboard/estimates",
  calendar:     "/dashboard/calendar",
  booking:      "/dashboard/booking",
  groups:       "/dashboard/groups",
  blog:         "/dashboard/blog",
  saved:        "/dashboard/saved",
  subscription: "/dashboard/subscription",
  settings:     "/dashboard/settings",
};
