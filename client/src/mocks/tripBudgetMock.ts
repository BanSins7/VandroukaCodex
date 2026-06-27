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
  fallback: string;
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

export const DEFAULT_TRIP_BUDGET: TripBudgetSnapshot = {
  currency: "USD",
  totalBudget: 4800,
  totalSpent: 3695,
  travelerCount: 4,
  categories: [
    {
      id: "transport",
      labelKey: "tripWorkspace.budget.categories.transport",
      fallback: "Транспорт",
      icon: Plane,
      spent: 1200,
      limit: 1500,
    },
    {
      id: "accommodation",
      labelKey: "tripWorkspace.budget.categories.accommodation",
      fallback: "Проживание",
      icon: BedDouble,
      spent: 1400,
      limit: 1400,
    },
    {
      id: "food",
      labelKey: "tripWorkspace.budget.categories.food",
      fallback: "Еда и напитки",
      icon: UtensilsCrossed,
      spent: 350,
      limit: 600,
    },
    {
      id: "activities",
      labelKey: "tripWorkspace.budget.categories.activities",
      fallback: "Активности",
      icon: Ticket,
      spent: 290,
      limit: 500,
    },
    {
      id: "insurance",
      labelKey: "tripWorkspace.budget.categories.insurance",
      fallback: "Страховка",
      icon: Shield,
      spent: 85,
      limit: 150,
    },
    {
      id: "souvenirs",
      labelKey: "tripWorkspace.budget.categories.souvenirs",
      fallback: "Сувениры",
      icon: Gift,
      spent: 120,
      limit: 100,
    },
    {
      id: "connectivity",
      labelKey: "tripWorkspace.budget.categories.connectivity",
      fallback: "Связь и интернет",
      icon: Smartphone,
      spent: 45,
      limit: 80,
    },
    {
      id: "shopping",
      labelKey: "tripWorkspace.budget.categories.shopping",
      fallback: "Шопинг",
      icon: ShoppingBag,
      spent: 175,
      limit: 200,
    },
    {
      id: "other",
      labelKey: "tripWorkspace.budget.categories.other",
      fallback: "Прочее",
      icon: MoreHorizontal,
      spent: 30,
      limit: 150,
    },
  ],
  balances: [
    {
      id: "alex",
      name: "Alex",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Alex",
      status: "owes_you",
      amount: 120.5,
    },
    {
      id: "sam",
      name: "Sam",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Sam",
      status: "you_owe",
      amount: -45,
    },
    {
      id: "jordan",
      name: "Jordan",
      avatar: "https://api.dicebear.com/7.x/avataaars/svg?seed=Jordan",
      status: "settled",
      amount: 0,
    },
  ],
};

export function formatBudgetAmount(value: number, currency = "USD"): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });

  if (currency === "USD") return `$${formatted}`;
  if (currency === "EUR") return `€${formatted}`;
  if (currency === "BYN") return `${formatted} BYN`;
  return `${formatted} ${currency}`;
}
