"use client";

import { BedDouble, Pencil, Plane, Plus, RefreshCw, Sparkles, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import {
  createEmptyBudget,
  formatBudgetAmount,
  type BudgetCategory,
  type BudgetCategoryId,
  type TripBudgetSnapshot,
} from "@/types/tripBudget";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { convertCurrency } from "@/lib/currencyRates";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import {
  createTripBudgetExpense,
  saveTripBudget,
  useTripBudget,
} from "@/hooks/useTripWorkspaceSections";
import { TripBudgetSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripBudgetView.module.scss";

interface TripBudgetViewProps {
  tripId: string;
}

const CURRENCIES = ["BYN", "RUB", "USD", "EUR"] as const;
type BudgetCurrency = (typeof CURRENCIES)[number];
const BUDGET_STEPS = [100, 500, 1000] as const;
const CHART_COLORS = ["#4D7895", "#6F72B8", "#5F86A3", "#8BA8BD", "#7B6FB0", "#3F6F91", "#9BB7CB", "#6B7C8F", "#A7B6C4"];

function normalizeBudgetCurrency(currency: string): BudgetCurrency {
  return CURRENCIES.includes(currency as BudgetCurrency) ? (currency as BudgetCurrency) : "BYN";
}

type BudgetExpense = {
  id: string;
  title: string;
  categoryId: BudgetCategoryId;
  amount: number;
  currency: string;
  createdAt: string;
  estimated?: boolean;
  source?: string;
  day?: number | null;
  itemType?: string | null;
  image?: string;
  splitPolicy?: "equal" | "exact" | "percentage" | "individual";
  revision?: number;
  sourceKind?: string;
  allocations?: Array<{
    membershipId: string | null;
    userId: string;
    name: string;
    amount: number;
    percentage: number | null;
  }>;
};

type ApiBudget = {
  currency?: string;
  total_budget?: number;
  total_spent?: number;
  traveler_count?: number;
  categories?: Array<{ id: string; spent: number; limit: number }>;
  balances?: TripBudgetSnapshot["balances"];
  warnings?: Array<{ key: string; fallback: string }>;
  my_total?: number;
  view?: "organizer" | "member";
  participant_totals?: Array<{
    userId: string;
    name: string;
    amount: number;
    categories: Array<{ categoryId: string; amount: number }>;
  }>;
  expenses?: Array<{
    id: string;
    title: string;
    category_id?: string;
    categoryId?: string;
    amount: number;
    currency?: string;
    created_at?: string;
    createdAt?: string;
    estimated?: boolean;
    source?: string | null;
    day?: number | null;
    item_type?: string | null;
    itemType?: string | null;
    image?: string | null;
    splitPolicy?: "equal" | "exact" | "percentage" | "individual";
    revision?: number;
    sourceKind?: string;
    allocations?: BudgetExpense["allocations"];
  }>;
};

function createEmptyBudgetState(): TripBudgetSnapshot {
  const empty = createEmptyBudget();
  return {
    ...empty,
    categories: empty.categories.map((c) => ({ ...c })),
    balances: empty.balances.map((b) => ({ ...b })),
  };
}

function budgetStatusTone(spentPercent: number, categories: BudgetCategory[]) {
  if (spentPercent >= 95 || categories.some((c) => c.spent > c.limit)) return "danger" as const;
  if (spentPercent >= 80 || categories.some((c) => c.spent >= c.limit)) return "warning" as const;
  return "success" as const;
}

function distributeLimitsEvenly(total: number, categories: BudgetCategory[]) {
  if (total <= 0 || categories.length === 0) return {} as Record<string, string>;
  const perCategory = Math.floor(total / categories.length);
  const remainder = total - perCategory * categories.length;
  const next: Record<string, string> = {};
  categories.forEach((c, index) => {
    next[c.id] = String(perCategory + (index === 0 ? remainder : 0));
  });
  return next;
}

function convertBudgetValue(value: number, from: string, to: string) {
  if (from === to) return value;
  return Math.round(convertCurrency(value, from, to) * 100) / 100;
}

function buildConicGradient(segments: Array<{ color: string; value: number }>): string {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (total <= 0) return "conic-gradient(var(--c-bg-subtle) 0deg 360deg)";

  let cursor = 0;
  const stops = segments.map((segment) => {
    const start = cursor;
    const end = cursor + (segment.value / total) * 360;
    cursor = end;
    return `${segment.color} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function CategoryRow({
  category,
  currency,
  onClick,
}: {
  category: BudgetCategory;
  currency: string;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const Icon = category.icon;
  const percent = category.limit > 0 ? Math.min(100, Math.round((category.spent / category.limit) * 100)) : 0;
  const overLimit = category.limit > 0 && category.spent > category.limit;
  const atLimit = category.limit > 0 && category.spent >= category.limit;

  return (
    <button type="button" className={styles.categoryRow} onClick={onClick}>
      <div className={cn(styles.categoryIcon, atLimit && styles.categoryIconFull)}>
        <Icon size={16} aria-hidden />
      </div>
      <div className={styles.categoryMain}>
        <div className={styles.categoryHead}>
          <span className={styles.categoryName}>{t(category.labelKey)}</span>
          <span className={cn(styles.categoryAmounts, overLimit && styles.categoryOver)}>
            {formatBudgetAmount(category.spent, currency)}
            {" / "}
            {formatBudgetAmount(category.limit, currency)}
          </span>
        </div>
        <div className={styles.categoryBar} aria-hidden>
          <span
            className={cn(
              styles.categoryBarFill,
              atLimit && styles.categoryBarFull,
              overLimit && styles.categoryBarOver
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </button>
  );
}

export function TripBudgetView({ tripId }: TripBudgetViewProps) {
  const { t } = useTranslation();
  const { user, isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const updateBudget = useTripsStore((s) => s.updateBudget);
  const updateTrip = useTripsStore((s) => s.updateTrip);
  const { data: apiBudget, isLoading, hasLoaded, refetch } = useTripBudget(tripId);

  const [budget, setBudget] = useState<TripBudgetSnapshot>(() => createEmptyBudgetState());
  const [ledger, setLedger] = useState<BudgetExpense[]>([]);
  const [budgetWarnings, setBudgetWarnings] = useState<Array<{ key: string; fallback: string }>>([]);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [editBudgetOpen, setEditBudgetOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [categoryDetail, setCategoryDetail] = useState<BudgetCategory | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<BudgetCategoryId>("food");
  const [expenseSplitPolicy, setExpenseSplitPolicy] = useState<"equal" | "exact" | "percentage" | "individual">("individual");
  const [expenseAllocations, setExpenseAllocations] = useState<Record<string, { selected: boolean; amount: string; percentage: string }>>({});
  const [budgetView, setBudgetView] = useState<"organizer" | "member">("organizer");
  const [myTotal, setMyTotal] = useState(0);
  const [participantTotals, setParticipantTotals] = useState<NonNullable<ApiBudget["participant_totals"]>>([]);
  const [draftCurrency, setDraftCurrency] = useState<BudgetCurrency>(() => normalizeBudgetCurrency(budget.currency));
  const [draftTotalBudget, setDraftTotalBudget] = useState("");
  const [draftCategoryLimits, setDraftCategoryLimits] = useState<Record<string, string>>({});
  const [draftCategoryLimit, setDraftCategoryLimit] = useState("");
  const [draftAllocation, setDraftAllocation] = useState({ transport: 30, stay: 45, food: 15, fun: 10 });

  useEffect(() => {
    const onBudgetUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tripId?: string }>).detail;
      if (detail?.tripId === tripId) void refetch();
    };
    window.addEventListener("trip-budget-updated", onBudgetUpdated);
    return () => window.removeEventListener("trip-budget-updated", onBudgetUpdated);
  }, [refetch, tripId]);

  // Pure helper: compute next allocation from a changed value, keeping sum = 100
  function computeNextAllocation(
    current: typeof draftAllocation,
    changedKey: string,
    newValue: number
  ): typeof draftAllocation {
    const clamped = Math.max(5, Math.min(90, newValue));
    const remaining = 100 - clamped;
    const others = Object.keys(current).filter((k) => k !== changedKey) as (keyof typeof current)[];
    const otherTotal = others.reduce((sum, k) => sum + current[k], 0);
    const next = { ...current, [changedKey]: clamped };

    if (otherTotal <= 0) {
      const evenShare = Math.floor(remaining / others.length);
      others.forEach((k, i) => {
        next[k] = i === others.length - 1 ? remaining - evenShare * (others.length - 1) : evenShare;
      });
    } else {
      let assigned = 0;
      others.forEach((k, i) => {
        const proportion = current[k] / otherTotal;
        const share = i === others.length - 1
          ? remaining - assigned
          : Math.round(remaining * proportion);
        next[k] = Math.max(5, Math.min(90, share));
        assigned += next[k];
      });
      const sum = Object.values(next).reduce((a, b) => a + b, 0);
      if (sum !== 100 && others.length > 0) {
        next[others[others.length - 1]] += 100 - sum;
      }
    }
    return next;
  }

  // Extract 4 main category percentages from current limits
  const initAllocationFromLimits = useCallback((total: number, limits: Record<string, string>) => {
    const cats = ["transport", "accommodation", "food", "activities"] as const;
    const limitValues = cats.map((c) => {
      const raw = limits[c]?.trim();
      return raw === "" || raw === undefined ? 0 : Math.max(0, Number.parseFloat(raw.replace(",", ".")) || 0);
    });
    const sum = limitValues.reduce((a, b) => a + b, 0);
    if (sum <= 0 || total <= 0) {
      // Fall back to creation state allocation or default even split
      const csAlloc = trip?.creationState?.budgetAllocation;
      if (csAlloc) {
        setDraftAllocation({ ...csAlloc });
        return;
      }
      setDraftAllocation({ transport: 30, stay: 45, food: 15, fun: 10 });
      return;
    }
    const alloc: Record<string, number> = {};
    cats.forEach((c, i) => {
      alloc[c === "accommodation" ? "stay" : c] = Math.round((limitValues[i] / sum) * 100);
    });
    // Ensure sum is exactly 100
    const allocSum = Object.values(alloc).reduce((a, b) => a + b, 0);
    if (allocSum !== 100 && allocSum > 0) {
      const diff = 100 - allocSum;
      alloc.stay = Math.max(0, (alloc.stay ?? 0) + diff);
    }
    setDraftAllocation(alloc as typeof draftAllocation);
  }, [trip?.creationState?.budgetAllocation]);

  // Recalculate category limits from allocation percentages
  const applyAllocationToLimits = useCallback((total: number, alloc: typeof draftAllocation) => {
    const catMap: Record<string, string> = {
      transport: "transport",
      stay: "accommodation",
      food: "food",
      fun: "activities",
    };
    const entries = Object.entries(alloc) as [string, number][];
    let assigned = 0;
    entries.forEach(([key, percent], index) => {
      const catId = catMap[key];
      if (!catId) return;
      const isLast = index === entries.length - 1;
      const limit = isLast
        ? total - assigned
        : Math.floor((total * percent) / 100);
      assigned += limit;
      setDraftCategoryLimits((prev) => ({
        ...prev,
        [catId]: String(Math.max(0, Math.round(limit * 100) / 100)),
      }));
    });
  }, []);

  // When one slider changes, adjust others to keep sum = 100
  const handleAllocationChange = useCallback((key: string, newPercent: number) => {
    setDraftAllocation((prev) => computeNextAllocation(prev, key, newPercent));
  }, []);

  useEffect(() => {
    if (!apiBudget || isGuest) return;
    const data = apiBudget as ApiBudget;
    const categories = data.categories ?? [];
    const resolvedCurrency = normalizeBudgetCurrency(
      String(data.currency ?? trip?.currency ?? trip?.creationState?.budgetCurrency ?? "BYN")
    );
    setBudget((prev) => ({
      ...prev,
      currency: resolvedCurrency,
      totalBudget: Number(data.total_budget ?? 0),
      totalSpent: Number(data.total_spent ?? 0),
      travelerCount: Math.max(1, Number(data.traveler_count ?? 1)),
      categories: prev.categories.map((c) => {
        const fromApi = categories.find((x) => x.id === c.id);
        return fromApi ? { ...c, spent: fromApi.spent, limit: fromApi.limit } : { ...c, spent: 0, limit: 0 };
      }),
      balances: data.balances ?? [],
    }));
    setBudgetWarnings(data.warnings ?? []);
    setBudgetView(data.view ?? "organizer");
    setMyTotal(Number(data.my_total ?? 0));
    setParticipantTotals(data.participant_totals ?? []);
    setLedger(
      (data.expenses ?? []).map((expense) => ({
        id: expense.id,
        title: expense.title,
        categoryId: (expense.categoryId ?? expense.category_id ?? "other") as BudgetCategoryId,
        amount: Number(expense.amount ?? 0),
        currency: expense.currency ?? data.currency ?? "USD",
        createdAt: expense.createdAt ?? expense.created_at ?? new Date().toISOString(),
        estimated: expense.estimated ?? false,
        source: expense.source ?? undefined,
        day: expense.day ?? null,
        itemType: expense.itemType ?? expense.item_type ?? null,
        image: expense.image ?? undefined,
        splitPolicy: expense.splitPolicy,
        revision: expense.revision,
        sourceKind: expense.sourceKind,
        allocations: expense.allocations,
      }))
    );
  }, [apiBudget, isGuest, trip?.currency, trip?.creationState?.budgetCurrency]);

  const spentPercent = budget.totalBudget > 0 ? Math.round((budget.totalSpent / budget.totalBudget) * 100) : 0;
  const remaining = budget.totalBudget - budget.totalSpent;
  const statusTone = budgetStatusTone(spentPercent, budget.categories);

  const openAddExpense = (categoryId?: BudgetCategoryId) => {
    if (categoryId) setExpenseCategory(categoryId);
    setExpenseTitle("");
    setExpenseAmount("");
    const participants = (trip?.members ?? []).filter((member) => member.membershipId);
    const own = participants.find((member) => member.id === user?.id) ?? participants[0];
    setExpenseSplitPolicy("individual");
    setExpenseAllocations(Object.fromEntries(participants.map((member) => [
      member.membershipId!,
      { selected: member.membershipId === own?.membershipId, amount: "", percentage: "" },
    ])));
    setAddExpenseOpen(true);
  };

  const persistBudget = async (
    nextTotal: number,
    nextCategories: BudgetCategory[],
    successMessage: string
  ): Promise<boolean> => {
    const safeTotal = Math.max(0, Math.round(nextTotal * 100) / 100);
    const previous = budget;

    setBudget((prev) => ({
      ...prev,
      totalBudget: safeTotal,
      categories: nextCategories,
    }));
    updateBudget(tripId, safeTotal);

    if (isGuest) {
      showToast.success(successMessage);
      return true;
    }

    setSavingBudget(true);
    try {
      await saveTripBudget(tripId, {
        total_budget: safeTotal,
        categories: nextCategories.map((c) => ({
          id: c.id,
          limit: c.limit,
          spent: c.spent,
        })),
      });
      await refetch();
      showToast.success(successMessage);
      return true;
    } catch {
      setBudget(previous);
      updateBudget(tripId, previous.totalBudget);
      showToast.error(t("tripWorkspace.budget.budgetSaveError"));
      return false;
    } finally {
      setSavingBudget(false);
    }
  };

  const openEditBudget = () => {
    setDraftTotalBudget(String(budget.totalBudget || ""));
    const limits = Object.fromEntries(budget.categories.map((c) => [c.id, String(c.limit || "")]));
    setDraftCategoryLimits(limits);
    // Initialize allocation sliders from current limits
    initAllocationFromLimits(budget.totalBudget, limits);
    setEditBudgetOpen(true);
  };

  const openCategoryDetail = (category: BudgetCategory) => {
    setCategoryDetail(category);
    setDraftCategoryLimit(String(category.limit || ""));
  };

  const handleSaveBudgetEdit = async () => {
    const nextTotal = Number.parseFloat(draftTotalBudget.replace(",", "."));
    if (!Number.isFinite(nextTotal) || nextTotal < 0) {
      showToast.error(t("tripWorkspace.budget.budgetInvalid"));
      return;
    }

    const nextCategories = budget.categories.map((c) => {
      const raw = draftCategoryLimits[c.id]?.trim() ?? "";
      const limit = raw === "" ? 0 : Number.parseFloat(raw.replace(",", "."));
      return {
        ...c,
        limit: Number.isFinite(limit) && limit >= 0 ? limit : c.limit,
      };
    });

    // Also persist allocation percentages to creationState so Alesya can see them
    if (!isGuest && trip) {
      try {
        await useTripsStore.getState().patchCreationState(tripId, {
          budgetAllocation: draftAllocation,
        });
      } catch {
        // non-critical — just log
        console.warn("[TripBudget] failed to persist allocation to creationState");
      }
    } else if (isGuest && trip) {
      useTripsStore.getState().patchCreationState(tripId, {
        budgetAllocation: draftAllocation,
      });
    }

    const ok = await persistBudget(
      nextTotal,
      nextCategories,
      t("tripWorkspace.budget.budgetUpdated")
    );
    if (ok) setEditBudgetOpen(false);
  };

  const handleDistributeEvenly = () => {
    const total = Number.parseFloat(draftTotalBudget.replace(",", "."));
    if (!Number.isFinite(total) || total <= 0) {
      showToast.info(t("tripWorkspace.budget.setTotalFirst"));
      return;
    }
    setDraftCategoryLimits(distributeLimitsEvenly(total, budget.categories));
  };

  const handleSaveCategoryLimit = async () => {
    if (!categoryDetail) return;
    const limit = Number.parseFloat(draftCategoryLimit.replace(",", "."));
    if (!Number.isFinite(limit) || limit < 0) {
      showToast.error(t("tripWorkspace.budget.budgetInvalid"));
      return;
    }

    const nextCategories = budget.categories.map((c) =>
      c.id === categoryDetail.id ? { ...c, limit } : c
    );
    const ok = await persistBudget(
      budget.totalBudget,
      nextCategories,
      t("tripWorkspace.budget.categoryLimitUpdated")
    );
    if (ok) setCategoryDetail(null);
  };

  const handleSaveExpense = async () => {
    const amount = Number.parseFloat(expenseAmount.replace(",", "."));
    if (!expenseTitle.trim() || !Number.isFinite(amount) || amount <= 0) {
      showToast.error(t("tripWorkspace.budget.expenseInvalid"));
      return;
    }
    const selectedAllocations = Object.entries(expenseAllocations)
      .filter(([, value]) => value.selected)
      .map(([membershipId, value]) => ({
        membershipId,
        amount: value.amount.trim() === "" ? undefined : Number.parseFloat(value.amount.replace(",", ".")),
        percentage: value.percentage.trim() === "" ? undefined : Number.parseFloat(value.percentage.replace(",", ".")),
      }));
    if (!isGuest && (selectedAllocations.length === 0 || (expenseSplitPolicy === "individual" && selectedAllocations.length !== 1))) {
      showToast.error(t("tripWorkspace.budget.splitParticipantsInvalid"));
      return;
    }
    if (
      !isGuest &&
      expenseSplitPolicy === "exact" &&
      Math.abs(selectedAllocations.reduce((sum, allocation) => sum + (allocation.amount ?? 0), 0) - amount) > 0.001
    ) {
      showToast.error(t("tripWorkspace.budget.splitExactInvalid"));
      return;
    }
    if (
      !isGuest &&
      expenseSplitPolicy === "percentage" &&
      Math.abs(selectedAllocations.reduce((sum, allocation) => sum + (allocation.percentage ?? 0), 0) - 100) > 0.001
    ) {
      showToast.error(t("tripWorkspace.budget.splitPercentageInvalid"));
      return;
    }

    if (!isGuest) {
      try {
        await createTripBudgetExpense(tripId, {
          category_id: expenseCategory,
          title: expenseTitle.trim(),
          amount,
          currency: budget.currency,
          paid_by: user?.id,
          split_policy: expenseSplitPolicy,
          allocations: selectedAllocations,
        });
        refetch();
      } catch {
        showToast.error(t("tripWorkspace.budget.expenseSaveError"));
        return;
      }
    }

    setBudget((prev) => {
      const categories = prev.categories.map((c) =>
        c.id === expenseCategory ? { ...c, spent: c.spent + amount } : c
      );
      return {
        ...prev,
        totalSpent: prev.totalSpent + amount,
        categories,
      };
    });
    setLedger((prev) => [
      {
        id: `expense-${Date.now()}`,
        title: expenseTitle.trim(),
        categoryId: expenseCategory,
        amount,
        currency: budget.currency,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);

    setAddExpenseOpen(false);
    showToast.success(t("tripWorkspace.budget.expenseAdded"));
  };

  const handleSaveCurrency = async () => {
    if (draftCurrency !== budget.currency) {
      const previous = budget;
      const nextBudget: TripBudgetSnapshot = {
        ...budget,
        currency: draftCurrency,
        totalBudget: convertBudgetValue(budget.totalBudget, budget.currency, draftCurrency),
        totalSpent: convertBudgetValue(budget.totalSpent, budget.currency, draftCurrency),
        categories: budget.categories.map((category) => ({
          ...category,
          limit: convertBudgetValue(category.limit, budget.currency, draftCurrency),
          spent: convertBudgetValue(category.spent, budget.currency, draftCurrency),
        })),
        balances: budget.balances.map((balance) => ({
          ...balance,
          amount: convertBudgetValue(balance.amount, budget.currency, draftCurrency),
        })),
      };

      setBudget(nextBudget);
      updateBudget(tripId, nextBudget.totalBudget);

      if (!isGuest) {
        try {
          await saveTripBudget(tripId, {
            total_budget: nextBudget.totalBudget,
            currency: draftCurrency,
            categories: nextBudget.categories.map((category) => ({
              id: category.id,
              limit: category.limit,
              spent: category.spent,
            })),
          });
          await updateTrip(tripId, { totalBudget: nextBudget.totalBudget, currency: draftCurrency });
          await refetch();
        } catch {
          setBudget(previous);
          updateBudget(tripId, previous.totalBudget);
          showToast.error(t("tripWorkspace.budget.budgetSaveError"));
          return;
        }
      }

      setCurrencyOpen(false);
      showToast.success(t("tripWorkspace.budget.currencyChanged", { currency: draftCurrency }));
      return;
    }
    if (!isGuest) {
      await saveTripBudget(tripId, { total_budget: budget.totalBudget }).catch(() => undefined);
    }
    setBudget((prev) => ({ ...prev, currency: draftCurrency }));
    setCurrencyOpen(false);
    showToast.success(t("tripWorkspace.budget.currencyChanged", { currency: draftCurrency }));
  };

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripBudgetSkeleton />;
  }

  const ledgerRows = ledger.slice(0, 8);
  const expenseCategoryLabel = (categoryId: BudgetCategoryId) => {
    const category = budget.categories.find((item) => item.id === categoryId);
    return category ? t(category.labelKey) : t("tripWorkspace.budget.categories.other");
  };
  const chartSegments = budget.categories
    .map((category, index) => ({
      category,
      color: CHART_COLORS[index % CHART_COLORS.length],
      value: Math.max(category.limit, category.spent),
    }))
    .filter((segment) => segment.value > 0);
  const chartGradient = buildConicGradient(chartSegments);

  return (
    <div className={styles.root} data-trip-id={tripId}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("tripWorkspace.budget.title")}</h1>
          <p className={styles.subtitle}>
            {t("tripWorkspace.budget.subtitle")}
          </p>
        </div>

        <div className={styles.headerActions}>
          {budgetView === "organizer" && (
            <>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Pencil size={15} />}
                onClick={openEditBudget}
                disabled={savingBudget}
              >
                {t("tripWorkspace.budget.editBudget")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                leftIcon={<RefreshCw size={15} />}
                onClick={() => {
                  setDraftCurrency(normalizeBudgetCurrency(budget.currency));
                  setCurrencyOpen(true);
                }}
              >
                {t("tripWorkspace.budget.changeCurrency")}
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus size={15} />}
            data-alesya-target="budget-add"
            onClick={() => openAddExpense()}
          >
            {t("tripWorkspace.budget.addExpense")}
          </Button>
        </div>
      </header>

      {budgetWarnings.length > 0 && (
        <section className={styles.warnings} aria-label={t("tripWorkspace.budget.warnings.title")}>
          {budgetWarnings.map((warning) => (
            <Badge key={warning.key} tone="warning" size="sm">
              {t(warning.key, warning.fallback)}
            </Badge>
          ))}
        </section>
      )}

      <div className={styles.grid}>
        <section className={cn(styles.card, styles.totalCard)} data-alesya-target="budget-total">
          <div className={styles.cardHead}>
            <h2>{budgetView === "member" ? t("tripWorkspace.budget.myBudget") : t("tripWorkspace.budget.totalEstimatedCost")}</h2>
            <div className={styles.totalHeadActions}>
              {budgetView === "organizer" && (
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={t("tripWorkspace.budget.editBudget")}
                  onClick={openEditBudget}
                  disabled={savingBudget}
                >
                  <Pencil size={15} />
                </button>
              )}
            </div>
          </div>

          <div className={styles.totalAmount}>
            <span className={styles.totalSpent}>{formatBudgetAmount(budgetView === "member" ? myTotal : budget.totalSpent, budget.currency)}</span>
            {budgetView === "organizer" && (
              <button type="button" className={styles.totalLimitBtn} onClick={openEditBudget}>
                / {formatBudgetAmount(budget.totalBudget, budget.currency)}
              </button>
            )}
          </div>

          <div className={styles.totalBar} aria-hidden>
            <span
              className={cn(
                styles.totalBarFill,
                statusTone === "warning" && styles.totalBarWarning,
                statusTone === "danger" && styles.totalBarDanger
              )}
              style={{ width: `${Math.min(100, spentPercent)}%` }}
            />
          </div>

          <div className={styles.totalFooter}>
            <span>{t("tripWorkspace.budget.percentSpent", { percent: spentPercent })}</span>
            <span>
              {t("tripWorkspace.budget.remaining", {
                amount: formatBudgetAmount(remaining, budget.currency),
              })}
            </span>
          </div>
        </section>

        {budgetView === "organizer" && participantTotals.length > 0 && (
          <section className={cn(styles.card, styles.ledgerCard)}>
            <div className={styles.cardHead}>
              <h2>{t("tripWorkspace.budget.participantBreakdown")}</h2>
            </div>
            <ul className={styles.ledgerPreviewList}>
              {participantTotals.map((participant) => (
                <li key={participant.userId} className={styles.ledgerPreviewRow}>
                  <div className={styles.ledgerPreviewMain}>
                    <strong>{participant.name}</strong>
                    <span>
                      {participant.categories.map((category) =>
                        `${expenseCategoryLabel(category.categoryId as BudgetCategoryId)}: ${formatBudgetAmount(category.amount, budget.currency)}`
                      ).join(" · ")}
                    </span>
                  </div>
                  <strong>{formatBudgetAmount(participant.amount, budget.currency)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={cn(styles.card, styles.categoriesCard)}>
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.categoryBreakdown")}</h2>
            <button type="button" className={styles.linkBtn} onClick={() => openAddExpense()}>
              {t("tripWorkspace.budget.addExpense")}
            </button>
          </div>
          <div className={styles.chartPanel}>
            <div
              className={styles.donutChart}
              style={{ background: chartGradient }}
              role="img"
              aria-label={t("tripWorkspace.budget.categoryChart")}
            >
              <div className={styles.donutCenter}>
                <strong>{spentPercent}%</strong>
                <span>{t("tripWorkspace.budget.spent")}</span>
              </div>
            </div>
            <div className={styles.chartLegend}>
              {chartSegments.length ? chartSegments.slice(0, 6).map((segment) => (
                <button
                  key={segment.category.id}
                  type="button"
                  className={styles.chartLegendItem}
                  onClick={() => openCategoryDetail(segment.category)}
                >
                  <i style={{ backgroundColor: segment.color }} />
                  <span>{t(segment.category.labelKey)}</span>
                  <strong>{formatBudgetAmount(segment.value, budget.currency)}</strong>
                </button>
              )) : (
                <p>{t("tripWorkspace.budget.chartEmpty")}</p>
              )}
            </div>
          </div>
          <div className={styles.categoryList}>
            {budget.categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                currency={budget.currency}
                onClick={() => openCategoryDetail(category)}
              />
            ))}
          </div>
        </section>

        <section className={cn(styles.card, styles.ledgerCard)}>
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.ledgerTitle")}</h2>
            <button type="button" className={styles.linkBtn} onClick={() => setLedgerOpen(true)}>
              {t("tripWorkspace.budget.balances.viewLedger")}
            </button>
          </div>

          <ul className={styles.ledgerPreviewList}>
            {ledgerRows.map((row) => (
              <li key={row.id} className={styles.ledgerPreviewRow}>
                <div className={styles.ledgerPreviewMain}>
                  <strong>{row.title}</strong>
                  <span>
                    {expenseCategoryLabel(row.categoryId)}
                    {row.day ? ` · ${t("tripWorkspace.budget.day", { day: row.day })}` : ""}
                    {row.source ? ` · ${row.source}` : ""}
                  </span>
                </div>
                <div className={styles.ledgerPreviewAmount}>
                  {row.estimated && (
                    <Badge tone="warning" size="sm">
                      {t("tripWorkspace.budget.estimated")}
                    </Badge>
                  )}
                  <span>{formatBudgetAmount(row.amount, row.currency || budget.currency)}</span>
                </div>
              </li>
            ))}
            {ledgerRows.length === 0 && (
              <li className={styles.ledgerPreviewRow}>
                <div className={styles.ledgerPreviewMain}>
                  <strong>{t("tripWorkspace.budget.ledgerEmpty")}</strong>
                  <span>{t("tripWorkspace.budget.ledgerEmptyHint")}</span>
                </div>
              </li>
            )}
          </ul>
        </section>
      </div>

      <Modal
        open={addExpenseOpen}
        onClose={() => setAddExpenseOpen(false)}
        title={t("tripWorkspace.budget.addExpense")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setAddExpenseOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveExpense()}>
              {t("common.save")}
            </Button>
          </div>
        }
      >
        <div className={styles.formStack}>
          <Input
            label={t("tripWorkspace.budget.expenseTitle")}
            value={expenseTitle}
            onChange={(e) => setExpenseTitle(e.target.value)}
            placeholder={t("tripWorkspace.budget.expenseTitlePlaceholder")}
          />
          <Input
            label={t("tripWorkspace.budget.expenseAmount")}
            type="number"
            min="0"
            step="0.01"
            value={expenseAmount}
            onChange={(e) => setExpenseAmount(e.target.value)}
          />
          <Select
            label={t("tripWorkspace.budget.expenseCategory")}
            value={expenseCategory}
            onChange={(e) => setExpenseCategory(e.target.value as BudgetCategoryId)}
          >
            {budget.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {t(c.labelKey)}
              </option>
            ))}
          </Select>
          <Select
            label={t("tripWorkspace.budget.splitPolicy")}
            value={expenseSplitPolicy}
            onChange={(event) => {
              const next = event.target.value as typeof expenseSplitPolicy;
              setExpenseSplitPolicy(next);
              if (next === "individual") {
                const selected = Object.entries(expenseAllocations).find(([, value]) => value.selected)?.[0]
                  ?? Object.keys(expenseAllocations)[0];
                setExpenseAllocations((current) => Object.fromEntries(
                  Object.entries(current).map(([id, value]) => [id, { ...value, selected: id === selected }])
                ));
              }
            }}
          >
            <option value="individual">{t("tripWorkspace.budget.splitPolicies.individual")}</option>
            <option value="equal">{t("tripWorkspace.budget.splitPolicies.equal")}</option>
            <option value="exact">{t("tripWorkspace.budget.splitPolicies.exact")}</option>
            <option value="percentage">{t("tripWorkspace.budget.splitPolicies.percentage")}</option>
          </Select>
          <div className={styles.formStack} role="group" aria-label={t("tripWorkspace.budget.splitParticipants")}>
            {(trip?.members ?? []).filter((member) => member.membershipId).map((member) => {
              const membershipId = member.membershipId!;
              const allocation = expenseAllocations[membershipId] ?? { selected: false, amount: "", percentage: "" };
              return (
                <div key={membershipId} className={styles.categoryLimitRow}>
                  <label>
                    <input
                      type={expenseSplitPolicy === "individual" ? "radio" : "checkbox"}
                      name="expense-participant"
                      checked={allocation.selected}
                      onChange={(event) => {
                        setExpenseAllocations((current) => {
                          if (expenseSplitPolicy === "individual") {
                            return Object.fromEntries(Object.entries(current).map(([id, value]) => [
                              id,
                              { ...value, selected: id === membershipId },
                            ]));
                          }
                          return { ...current, [membershipId]: { ...allocation, selected: event.target.checked } };
                        });
                      }}
                    />{" "}{member.name}
                  </label>
                  {allocation.selected && expenseSplitPolicy === "exact" && (
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={t("tripWorkspace.budget.splitAmountFor", { name: member.name })}
                      value={allocation.amount}
                      onChange={(event) => setExpenseAllocations((current) => ({
                        ...current,
                        [membershipId]: { ...allocation, amount: event.target.value },
                      }))}
                    />
                  )}
                  {allocation.selected && expenseSplitPolicy === "percentage" && (
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      aria-label={t("tripWorkspace.budget.splitPercentageFor", { name: member.name })}
                      value={allocation.percentage}
                      onChange={(event) => setExpenseAllocations((current) => ({
                        ...current,
                        [membershipId]: { ...allocation, percentage: event.target.value },
                      }))}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      <Modal
        open={editBudgetOpen}
        onClose={() => setEditBudgetOpen(false)}
        title={t("tripWorkspace.budget.editBudget")}
        subtitle={t("tripWorkspace.budget.editBudgetHint")}
        size="md"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditBudgetOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" disabled={savingBudget} onClick={() => void handleSaveBudgetEdit()}>
              {t("common.save")}
            </Button>
          </div>
        }
      >
        <div className={styles.formStack}>
          <Input
            label={t("tripWorkspace.budget.totalBudgetLimit")}
            type="number"
            min="0"
            step="1"
            value={draftTotalBudget}
            onChange={(e) => setDraftTotalBudget(e.target.value)}
          />
          <div className={styles.budgetStepRow}>
            {BUDGET_STEPS.map((step) => (
              <button
                key={`minus-${step}`}
                type="button"
                className={styles.budgetStepBtn}
                onClick={() => {
                  const current = Number.parseFloat(draftTotalBudget.replace(",", ".")) || 0;
                  setDraftTotalBudget(String(Math.max(0, current - step)));
                }}
              >
                −{step}
              </button>
            ))}
            {BUDGET_STEPS.map((step) => (
              <button
                key={`plus-${step}`}
                type="button"
                className={cn(styles.budgetStepBtn, styles.budgetStepBtnPlus)}
                onClick={() => {
                  const current = Number.parseFloat(draftTotalBudget.replace(",", ".")) || 0;
                  setDraftTotalBudget(String(current + step));
                }}
              >
                +{step}
              </button>
            ))}
          </div>

          {/* ── Interactive allocation sliders ── */}
          {Number.parseFloat(draftTotalBudget.replace(",", ".")) > 0 && (
            <div className={styles.allocationSection}>
              <div className={styles.allocationLabel}>
                <span>{t("tripWorkspace.budget.estimatedAllocation")}</span>
              </div>
              <div className={styles.allocationSliders}>
                {([
                  { key: "transport", icon: <Plane size={14} />, color: "#4D7895", labelKey: "tripWorkspace.budget.categories.transport" },
                  { key: "stay", icon: <BedDouble size={14} />, color: "#6F72B8", labelKey: "tripWorkspace.budget.categories.accommodation" },
                  { key: "food", icon: <UtensilsCrossed size={14} />, color: "#5F86A3", labelKey: "tripWorkspace.budget.categories.food" },
                  { key: "fun", icon: <Sparkles size={14} />, color: "#8BA8BD", labelKey: "tripWorkspace.budget.categories.activities" },
                ] as const).map((item) => {
                  const percent = draftAllocation[item.key];
                  const total = Number.parseFloat(draftTotalBudget.replace(",", ".")) || 0;
                  const amount = Math.round((total * percent) / 100);
                  return (
                    <div key={item.key} className={styles.allocationSliderRow}>
                      <div className={styles.allocSliderIcon} style={{ color: item.color }}>
                        {item.icon}
                      </div>
                      <div className={styles.allocSliderContent}>
                        <div className={styles.allocSliderHead}>
                          <span className={styles.allocSliderName}>{t(item.labelKey)}</span>
                          <span className={styles.allocSliderPercent}>
                            {percent}% · {formatBudgetAmount(amount, budget.currency)}
                          </span>
                        </div>
                        <div className={styles.allocSliderTrackWrap}>
                          <div className={styles.allocSliderTrack}>
                            <div
                              className={styles.allocSliderFill}
                              style={{ width: `${percent}%`, background: item.color }}
                            />
                          </div>
                          <input
                            type="range"
                            className={styles.allocSliderInput}
                            min={5}
                            max={90}
                            step={1}
                            value={percent}
                            onChange={(e) => {
                              const newVal = Number(e.target.value);
                              handleAllocationChange(item.key, newVal);
                              // Immediately update category limits using pure function
                              const totalNow = Number.parseFloat(draftTotalBudget.replace(",", ".")) || 0;
                              if (totalNow > 0) {
                                const nextAlloc = computeNextAllocation(draftAllocation, item.key, newVal);
                                applyAllocationToLimits(totalNow, nextAlloc);
                              }
                            }}
                            aria-label={t(item.labelKey)}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className={styles.divider} />

          <div className={styles.categoryLimitsHead}>
            <span>{t("tripWorkspace.budget.categoryLimits")}</span>
            <button type="button" className={styles.linkBtn} onClick={handleDistributeEvenly}>
              {t("tripWorkspace.budget.distributeEvenly")}
            </button>
          </div>

          <div className={styles.categoryLimitsList}>
            {budget.categories.map((category) => (
              <div key={category.id} className={styles.categoryLimitRow}>
                <span>{t(category.labelKey)}</span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={draftCategoryLimits[category.id] ?? ""}
                  onChange={(e) =>
                    setDraftCategoryLimits((prev) => ({ ...prev, [category.id]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <Modal
        open={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        title={t("tripWorkspace.budget.changeCurrency")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setCurrencyOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveCurrency()}>
              {t("common.save")}
            </Button>
          </div>
        }
      >
        <Select
          label={t("tripWorkspace.budget.currencyLabel")}
          value={draftCurrency}
          onChange={(e) => setDraftCurrency(normalizeBudgetCurrency(e.target.value))}
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </Modal>

      <Modal
        open={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        title={t("tripWorkspace.budget.balances.viewLedger")}
        size="md"
      >
        <ul className={styles.ledgerList}>
          {ledger.map((row) => (
            <li key={row.id} className={styles.ledgerRow}>
              <div>
                <strong>{row.title}</strong>
                <span>
                  {new Date(row.createdAt).toLocaleDateString()}
                  {row.day ? ` · ${t("tripWorkspace.budget.day", { day: row.day })}` : ""}
                  {row.source ? ` · ${row.source}` : ""}
                </span>
              </div>
              <div className={styles.ledgerAmount}>
                {row.estimated && (
                  <Badge tone="warning" size="sm">
                    {t("tripWorkspace.budget.estimated")}
                  </Badge>
                )}
                <span>{formatBudgetAmount(row.amount, row.currency || budget.currency)}</span>
              </div>
            </li>
          ))}
          {ledger.length === 0 && (
            <li className={styles.ledgerRow}>
              <div>
                <strong>{t("tripWorkspace.budget.ledgerEmpty")}</strong>
                <span>{t("tripWorkspace.budget.ledgerEmptyHint")}</span>
              </div>
            </li>
          )}
        </ul>
      </Modal>

      <Modal
        open={!!categoryDetail}
        onClose={() => setCategoryDetail(null)}
        title={categoryDetail ? t(categoryDetail.labelKey) : undefined}
        footer={
          categoryDetail && (
            <div className={styles.modalFooter}>
              <Button variant="outline" onClick={() => setCategoryDetail(null)}>
                {t("common.close")}
              </Button>
              <Button
                variant="primary"
                disabled={savingBudget}
                onClick={() => void handleSaveCategoryLimit()}
              >
                {t("tripWorkspace.budget.saveLimit")}
              </Button>
            </div>
          )
        }
      >
        {categoryDetail && (
          <div className={styles.categoryDetail}>
            <p>
              {formatBudgetAmount(categoryDetail.spent, budget.currency)} /{" "}
              {formatBudgetAmount(categoryDetail.limit, budget.currency)}
            </p>
            <div className={styles.categoryBar}>
              <span
                className={cn(
                  styles.categoryBarFill,
                  categoryDetail.spent >= categoryDetail.limit && styles.categoryBarFull
                )}
                style={{
                  width: `${
                    categoryDetail.limit > 0
                      ? Math.min(100, Math.round((categoryDetail.spent / categoryDetail.limit) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            <Input
              label={t("tripWorkspace.budget.categoryLimitLabel")}
              type="number"
              min="0"
              step="1"
              value={draftCategoryLimit}
              onChange={(e) => setDraftCategoryLimit(e.target.value)}
            />
            <Button
              variant="outline"
              block
              leftIcon={<Plus size={15} />}
              onClick={() => {
                openAddExpense(categoryDetail.id);
                setCategoryDetail(null);
              }}
            >
              {t("tripWorkspace.budget.addToCategory")}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
