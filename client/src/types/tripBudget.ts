import type { LucideIcon } from "lucide-react";
import {
  BedDouble,
  Gift,
  MoreHorizontal,
  Plane,
  Shield,
  ShoppingBag,
  Smartphone,
  Ticket,
  UtensilsCrossed,
} from "lucide-react";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale } from "@/i18n/locales";

export type BudgetCategoryId =
  | "transport"
  | "accommodation"
  | "food"
  | "activities"
  | "insurance"
  | "souvenirs"
  | "connectivity"
  | "shopping"
  | "other";

export interface BudgetCategory {
  id: BudgetCategoryId;
  labelKey: string;
  icon: LucideIcon;
  spent: number;
  limit: number;
}

export type BalanceStatus = "owes_you" | "you_owe" | "settled";

export interface BudgetBalance {
  id: string;
  name: string;
  avatar?: string;
  status: BalanceStatus;
  amount: number;
}

export interface TripBudgetSnapshot {
  currency: string;
  totalBudget: number;
  totalSpent: number;
  travelerCount: number;
  categories: BudgetCategory[];
  balances: BudgetBalance[];
}

const BUDGET_CATEGORY_DEFINITIONS: Omit<BudgetCategory, "spent" | "limit">[] = [
  {
    id: "transport",
    labelKey: "tripWorkspace.budget.categories.transport",
    icon: Plane,
  },
  {
    id: "accommodation",
    labelKey: "tripWorkspace.budget.categories.accommodation",
    icon: BedDouble,
  },
  {
    id: "food",
    labelKey: "tripWorkspace.budget.categories.food",
    icon: UtensilsCrossed,
  },
  {
    id: "activities",
    labelKey: "tripWorkspace.budget.categories.activities",
    icon: Ticket,
  },
  {
    id: "insurance",
    labelKey: "tripWorkspace.budget.categories.insurance",
    icon: Shield,
  },
  {
    id: "souvenirs",
    labelKey: "tripWorkspace.budget.categories.souvenirs",
    icon: Gift,
  },
  {
    id: "connectivity",
    labelKey: "tripWorkspace.budget.categories.connectivity",
    icon: Smartphone,
  },
  {
    id: "shopping",
    labelKey: "tripWorkspace.budget.categories.shopping",
    icon: ShoppingBag,
  },
  {
    id: "other",
    labelKey: "tripWorkspace.budget.categories.other",
    icon: MoreHorizontal,
  },
];

export function createEmptyBudget(): TripBudgetSnapshot {
  return {
    currency: "USD",
    totalBudget: 0,
    totalSpent: 0,
    travelerCount: 1,
    categories: BUDGET_CATEGORY_DEFINITIONS.map((c) => ({ ...c, spent: 0, limit: 0 })),
    balances: [],
  };
}

export function formatBudgetAmount(value: number, currency = "USD", locale?: string): string {
  const abs = Math.abs(value);
  const activeLocale =
    locale ??
    (typeof document !== "undefined" ? document.documentElement.lang : undefined);
  const formatted = abs.toLocaleString(BROWSER_LOCALE_TAGS[normalizeAppLocale(activeLocale)], {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

  if (currency === "USD") return `$${formatted}`;
  if (currency === "EUR") return `€${formatted}`;
  if (currency === "BYN") return `${formatted} BYN`;
  return `${formatted} ${currency}`;
}
