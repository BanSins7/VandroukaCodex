"use client";

import { Minus, Pencil, Plus, RefreshCw } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Avatar, AvatarGroup, Badge, Button, Input, Modal, Select } from "@/components/ui";
import {
  createEmptyBudget,
  formatBudgetAmount,
  type BalanceStatus,
  type BudgetCategory,
  type BudgetCategoryId,
  type TripBudgetSnapshot,
} from "@/types/tripBudget";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { convertCurrency } from "@/lib/currencyRates";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { createTripBudgetExpense, saveTripBudget, useTripBudget } from "@/hooks/useTripWorkspaceSections";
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
};

type ApiBudget = {
  currency?: string;
  total_budget?: number;
  total_spent?: number;
  traveler_count?: number;
  categories?: Array<{ id: string; spent: number; limit: number }>;
  balances?: TripBudgetSnapshot["balances"];
  warnings?: Array<{ key: string; fallback: string }>;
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

function balanceStatusLabel(status: BalanceStatus, t: TFunction) {
  if (status === "owes_you") return t("tripWorkspace.budget.balances.owesYou", "Должен вам");
  if (status === "you_owe") return t("tripWorkspace.budget.balances.youOwe", "Вы должны");
  return t("tripWorkspace.budget.balances.settled", "Рассчитались");
}

function formatBalanceAmount(amount: number, currency: string) {
  if (amount === 0) return formatBudgetAmount(0, currency);
  const prefix = amount > 0 ? "+" : "-";
  return `${prefix}${formatBudgetAmount(Math.abs(amount), currency)}`;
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
          <span className={styles.categoryName}>{t(category.labelKey, category.fallback)}</span>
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
  const [settleOpen, setSettleOpen] = useState(false);
  const [categoryDetail, setCategoryDetail] = useState<BudgetCategory | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<BudgetCategoryId>("food");
  const [draftCurrency, setDraftCurrency] = useState<BudgetCurrency>(() => normalizeBudgetCurrency(budget.currency));
  const [draftTotalBudget, setDraftTotalBudget] = useState("");
  const [draftCategoryLimits, setDraftCategoryLimits] = useState<Record<string, string>>({});
  const [draftCategoryLimit, setDraftCategoryLimit] = useState("");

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
      }))
    );
  }, [apiBudget, isGuest, trip?.currency, trip?.creationState?.budgetCurrency]);

  const spentPercent = budget.totalBudget > 0 ? Math.round((budget.totalSpent / budget.totalBudget) * 100) : 0;
  const remaining = budget.totalBudget - budget.totalSpent;
  const perPerson = Math.round(budget.totalSpent / Math.max(1, budget.travelerCount));
  const statusTone = budgetStatusTone(spentPercent, budget.categories);

  const participants = useMemo(
    () => [
      { id: user?.id ?? "me", name: user?.name ?? t("common.you", "Вы"), avatar: user?.avatar },
      ...(trip?.members ?? []).slice(0, 3),
    ],
    [trip?.members, user?.avatar, user?.id, user?.name, t]
  );

  const openAddExpense = (categoryId?: BudgetCategoryId) => {
    if (categoryId) setExpenseCategory(categoryId);
    setExpenseTitle("");
    setExpenseAmount("");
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
      showToast.error(t("tripWorkspace.budget.budgetSaveError", "Не удалось сохранить бюджет"));
      return false;
    } finally {
      setSavingBudget(false);
    }
  };

  const applyTotalBudgetChange = async (nextTotal: number) => {
    await persistBudget(
      nextTotal,
      budget.categories,
      t("tripWorkspace.budget.budgetUpdated", "Бюджет обновлён")
    );
  };

  const openEditBudget = () => {
    setDraftTotalBudget(String(budget.totalBudget || ""));
    setDraftCategoryLimits(
      Object.fromEntries(budget.categories.map((c) => [c.id, String(c.limit || "")]))
    );
    setEditBudgetOpen(true);
  };

  const openCategoryDetail = (category: BudgetCategory) => {
    setCategoryDetail(category);
    setDraftCategoryLimit(String(category.limit || ""));
  };

  const handleSaveBudgetEdit = async () => {
    const nextTotal = Number.parseFloat(draftTotalBudget.replace(",", "."));
    if (!Number.isFinite(nextTotal) || nextTotal < 0) {
      showToast.error(t("tripWorkspace.budget.budgetInvalid", "Укажите корректную сумму бюджета"));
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

    const ok = await persistBudget(
      nextTotal,
      nextCategories,
      t("tripWorkspace.budget.budgetUpdated", "Бюджет обновлён")
    );
    if (ok) setEditBudgetOpen(false);
  };

  const handleDistributeEvenly = () => {
    const total = Number.parseFloat(draftTotalBudget.replace(",", "."));
    if (!Number.isFinite(total) || total <= 0) {
      showToast.info(t("tripWorkspace.budget.setTotalFirst", "Сначала укажите общий бюджет"));
      return;
    }
    setDraftCategoryLimits(distributeLimitsEvenly(total, budget.categories));
  };

  const handleSaveCategoryLimit = async () => {
    if (!categoryDetail) return;
    const limit = Number.parseFloat(draftCategoryLimit.replace(",", "."));
    if (!Number.isFinite(limit) || limit < 0) {
      showToast.error(t("tripWorkspace.budget.budgetInvalid", "Укажите корректную сумму бюджета"));
      return;
    }

    const nextCategories = budget.categories.map((c) =>
      c.id === categoryDetail.id ? { ...c, limit } : c
    );
    const ok = await persistBudget(
      budget.totalBudget,
      nextCategories,
      t("tripWorkspace.budget.categoryLimitUpdated", "Лимит категории обновлён")
    );
    if (ok) setCategoryDetail(null);
  };

  const handleSaveExpense = async () => {
    const amount = Number.parseFloat(expenseAmount.replace(",", "."));
    if (!expenseTitle.trim() || !Number.isFinite(amount) || amount <= 0) {
      showToast.error(t("tripWorkspace.budget.expenseInvalid", "Укажите название и сумму"));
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
          split_with: (trip?.members ?? []).map((m) => m.id),
        });
        refetch();
      } catch {
        showToast.error(t("tripWorkspace.budget.expenseSaveError", "Не удалось сохранить расход"));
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
    showToast.success(t("tripWorkspace.budget.expenseAdded", "Расход добавлен"));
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
          showToast.error(t("tripWorkspace.budget.budgetSaveError", "Could not save budget"));
          return;
        }
      }

      setCurrencyOpen(false);
      showToast.success(t("tripWorkspace.budget.currencyChanged", "Currency: {{currency}}", { currency: draftCurrency }));
      return;
    }
    if (!isGuest) {
      await saveTripBudget(tripId, { total_budget: budget.totalBudget }).catch(() => undefined);
    }
    setBudget((prev) => ({ ...prev, currency: draftCurrency }));
    setCurrencyOpen(false);
    showToast.success(t("tripWorkspace.budget.currencyChanged", "Валюта: {{currency}}", { currency: draftCurrency }));
  };

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripBudgetSkeleton />;
  }

  const handleSettleConfirm = () => {
    setSettleOpen(false);
    showToast.success(t("tripWorkspace.budget.settleDone", "Запрос на расчёт отправлен группе"));
  };

  const statusBadgeLabel = () => {
    if (statusTone === "danger") return t("tripWorkspace.budget.overBudget", "Превышен");
    if (statusTone === "warning") return t("tripWorkspace.budget.tight", "На пределе");
    return t("tripWorkspace.budget.onTrack", "В норме");
  };

  const ledgerRows = ledger.slice(0, 8);
  const expenseCategoryLabel = (categoryId: BudgetCategoryId) => {
    const category = budget.categories.find((item) => item.id === categoryId);
    return category ? t(category.labelKey, category.fallback) : t("tripWorkspace.budget.categories.other", "Other");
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
          <h1 className={styles.title}>{t("tripWorkspace.budget.title", "Бюджет поездки")}</h1>
          <p className={styles.subtitle}>
            {t("tripWorkspace.budget.subtitle", "Отслеживайте расходы и рассчитывайтесь с группой.")}
          </p>
        </div>

        <div className={styles.headerActions}>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Pencil size={15} />}
            onClick={openEditBudget}
            disabled={savingBudget}
          >
            {t("tripWorkspace.budget.editBudget", "Настроить бюджет")}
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
            {t("tripWorkspace.budget.changeCurrency", "Сменить валюту")}
          </Button>
          <Button
            size="sm"
            variant="primary"
            leftIcon={<Plus size={15} />}
            data-alesya-target="budget-add"
            onClick={() => openAddExpense()}
          >
            {t("tripWorkspace.budget.addExpense", "Добавить расход")}
          </Button>
        </div>
      </header>

      {budgetWarnings.length > 0 && (
        <section className={styles.warnings} aria-label={t("tripWorkspace.budget.warnings.title", "Budget warnings")}>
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
            <h2>{t("tripWorkspace.budget.totalEstimatedCost", "Total estimated cost")}</h2>
            <div className={styles.totalHeadActions}>
              <Badge tone={statusTone} size="sm">
                {statusBadgeLabel()}
              </Badge>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={t("tripWorkspace.budget.editBudget", "Настроить бюджет")}
                onClick={openEditBudget}
                disabled={savingBudget}
              >
                <Pencil size={15} />
              </button>
            </div>
          </div>

          <div className={styles.totalAmount}>
            <span className={styles.totalSpent}>{formatBudgetAmount(budget.totalSpent, budget.currency)}</span>
            <button type="button" className={styles.totalLimitBtn} onClick={openEditBudget}>
              / {formatBudgetAmount(budget.totalBudget, budget.currency)}
            </button>
          </div>

          <div className={styles.budgetQuickAdjust} aria-label={t("tripWorkspace.budget.quickAdjust", "Быстрая настройка")}>
            {BUDGET_STEPS.map((step) => (
              <div key={step} className={styles.budgetQuickPair}>
                <button
                  type="button"
                  className={styles.budgetQuickBtn}
                  disabled={savingBudget || budget.totalBudget < step}
                  onClick={() => void applyTotalBudgetChange(budget.totalBudget - step)}
                >
                  <Minus size={14} aria-hidden />
                  {formatBudgetAmount(step, budget.currency)}
                </button>
                <button
                  type="button"
                  className={cn(styles.budgetQuickBtn, styles.budgetQuickBtnPlus)}
                  disabled={savingBudget}
                  onClick={() => void applyTotalBudgetChange(budget.totalBudget + step)}
                >
                  <Plus size={14} aria-hidden />
                  {formatBudgetAmount(step, budget.currency)}
                </button>
              </div>
            ))}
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
            <span>{t("tripWorkspace.budget.percentSpent", "{{percent}}% потрачено", { percent: spentPercent })}</span>
            <span>
              {t("tripWorkspace.budget.remaining", "{{amount}} осталось", {
                amount: formatBudgetAmount(remaining, budget.currency),
              })}
            </span>
          </div>
        </section>

        <section className={cn(styles.card, styles.perPersonCard)}>
          <h2>{t("tripWorkspace.budget.costPerPerson", "На человека")}</h2>
          <p className={styles.perPersonAmount}>{formatBudgetAmount(perPerson, budget.currency)}</p>
          <div className={styles.perPersonMeta}>
            <AvatarGroup max={4}>
              {participants.map((p) => (
                <Avatar key={p.id} src={p.avatar} name={p.name} size="sm" />
              ))}
            </AvatarGroup>
            <span>
              {t("tripWorkspace.budget.basedOnTravelers", "На основе {{count}} путешественников", {
                count: budget.travelerCount,
              }).toUpperCase()}
            </span>
          </div>
        </section>

        <section className={cn(styles.card, styles.categoriesCard)}>
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.categoryBreakdown", "По категориям")}</h2>
            <button type="button" className={styles.linkBtn} onClick={() => openAddExpense()}>
              {t("tripWorkspace.budget.addExpense", "Добавить расход")}
            </button>
          </div>
          <div className={styles.chartPanel}>
            <div
              className={styles.donutChart}
              style={{ background: chartGradient }}
              role="img"
              aria-label={t("tripWorkspace.budget.categoryChart", "Budget category chart")}
            >
              <div className={styles.donutCenter}>
                <strong>{spentPercent}%</strong>
                <span>{t("tripWorkspace.budget.spent", "spent")}</span>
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
                  <span>{t(segment.category.labelKey, segment.category.fallback)}</span>
                  <strong>{formatBudgetAmount(segment.value, budget.currency)}</strong>
                </button>
              )) : (
                <p>{t("tripWorkspace.budget.chartEmpty", "Set budget limits or add expenses to fill the chart.")}</p>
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

        <section className={cn(styles.card, styles.balancesCard)}>
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.balances.title", "Балансы")}</h2>
            <button type="button" className={styles.linkBtn} onClick={() => setSettleOpen(true)}>
              {t("tripWorkspace.budget.balances.settleUp", "Рассчитаться")}
            </button>
          </div>

          <ul className={styles.balanceList}>
            {budget.balances.map((item) => (
              <li key={item.id}>
                <button type="button" className={styles.balanceRow} onClick={() => setSettleOpen(true)}>
                  <Avatar src={item.avatar} name={item.name} size="sm" />
                  <div className={styles.balanceMain}>
                    <span className={styles.balanceName}>{item.name}</span>
                    <span className={styles.balanceStatus}>{balanceStatusLabel(item.status, t)}</span>
                  </div>
                  <span
                    className={cn(
                      styles.balanceAmount,
                      item.amount > 0 && styles.balancePositive,
                      item.amount < 0 && styles.balanceNegative
                    )}
                  >
                    {formatBalanceAmount(item.amount, budget.currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className={styles.balancesFooter}>
            <p>
              {t("tripWorkspace.budget.balances.totalSpend", "Общие траты группы: {{amount}}", {
                amount: formatBudgetAmount(budget.totalSpent, budget.currency),
              })}
            </p>
            <Button size="sm" variant="outline" block onClick={() => setLedgerOpen(true)}>
              {t("tripWorkspace.budget.balances.viewLedger", "Подробный журнал")}
            </Button>
          </div>
        </section>

        <section className={cn(styles.card, styles.ledgerCard)}>
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.ledgerTitle", "Cost details")}</h2>
            <button type="button" className={styles.linkBtn} onClick={() => setLedgerOpen(true)}>
              {t("tripWorkspace.budget.balances.viewLedger", "Detailed ledger")}
            </button>
          </div>

          <ul className={styles.ledgerPreviewList}>
            {ledgerRows.map((row) => (
              <li key={row.id} className={styles.ledgerPreviewRow}>
                <div className={styles.ledgerPreviewMain}>
                  <strong>{row.title}</strong>
                  <span>
                    {expenseCategoryLabel(row.categoryId)}
                    {row.day ? ` · ${t("tripWorkspace.budget.day", "Day {{day}}", { day: row.day })}` : ""}
                    {row.source ? ` · ${row.source}` : ""}
                  </span>
                </div>
                <div className={styles.ledgerPreviewAmount}>
                  {row.estimated && (
                    <Badge tone="warning" size="sm">
                      {t("tripWorkspace.budget.estimated", "Estimated")}
                    </Badge>
                  )}
                  <span>{formatBudgetAmount(row.amount, row.currency || budget.currency)}</span>
                </div>
              </li>
            ))}
            {ledgerRows.length === 0 && (
              <li className={styles.ledgerPreviewRow}>
                <div className={styles.ledgerPreviewMain}>
                  <strong>{t("tripWorkspace.budget.ledgerEmpty", "No expenses yet")}</strong>
                  <span>{t("tripWorkspace.budget.ledgerEmptyHint", "Add first expense and it appears here")}</span>
                </div>
              </li>
            )}
          </ul>
        </section>
      </div>

      <Modal
        open={addExpenseOpen}
        onClose={() => setAddExpenseOpen(false)}
        title={t("tripWorkspace.budget.addExpense", "Добавить расход")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setAddExpenseOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveExpense()}>
              {t("common.save", "Сохранить")}
            </Button>
          </div>
        }
      >
        <div className={styles.formStack}>
          <Input
            label={t("tripWorkspace.budget.expenseTitle", "Название")}
            value={expenseTitle}
            onChange={(e) => setExpenseTitle(e.target.value)}
            placeholder={t("tripWorkspace.budget.expenseTitlePlaceholder", "Ужин, такси…")}
          />
          <Input
            label={t("tripWorkspace.budget.expenseAmount", "Сумма")}
            type="number"
            min="0"
            step="0.01"
            value={expenseAmount}
            onChange={(e) => setExpenseAmount(e.target.value)}
          />
          <Select
            label={t("tripWorkspace.budget.expenseCategory", "Категория")}
            value={expenseCategory}
            onChange={(e) => setExpenseCategory(e.target.value as BudgetCategoryId)}
          >
            {budget.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {t(c.labelKey, c.fallback)}
              </option>
            ))}
          </Select>
        </div>
      </Modal>

      <Modal
        open={editBudgetOpen}
        onClose={() => setEditBudgetOpen(false)}
        title={t("tripWorkspace.budget.editBudget", "Настроить бюджет")}
        subtitle={t("tripWorkspace.budget.editBudgetHint", "Измените общий лимит и распределение по категориям")}
        size="md"
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setEditBudgetOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" disabled={savingBudget} onClick={() => void handleSaveBudgetEdit()}>
              {t("common.save", "Сохранить")}
            </Button>
          </div>
        }
      >
        <div className={styles.formStack}>
          <Input
            label={t("tripWorkspace.budget.totalBudgetLimit", "Общий лимит")}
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

          <div className={styles.categoryLimitsHead}>
            <span>{t("tripWorkspace.budget.categoryLimits", "Лимиты по категориям")}</span>
            <button type="button" className={styles.linkBtn} onClick={handleDistributeEvenly}>
              {t("tripWorkspace.budget.distributeEvenly", "Распределить поровну")}
            </button>
          </div>

          <div className={styles.categoryLimitsList}>
            {budget.categories.map((category) => (
              <div key={category.id} className={styles.categoryLimitRow}>
                <span>{t(category.labelKey, category.fallback)}</span>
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
        title={t("tripWorkspace.budget.changeCurrency", "Сменить валюту")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setCurrencyOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveCurrency()}>
              {t("common.save", "Сохранить")}
            </Button>
          </div>
        }
      >
        <Select
          label={t("tripWorkspace.budget.currencyLabel", "Валюта отображения")}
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
        title={t("tripWorkspace.budget.balances.viewLedger", "Подробный журнал")}
        size="md"
      >
        <ul className={styles.ledgerList}>
          {ledger.map((row) => (
            <li key={row.id} className={styles.ledgerRow}>
              <div>
                <strong>{row.title}</strong>
                <span>
                  {new Date(row.createdAt).toLocaleDateString()}
                  {row.day ? ` · ${t("tripWorkspace.budget.day", "Day {{day}}", { day: row.day })}` : ""}
                  {row.source ? ` · ${row.source}` : ""}
                </span>
              </div>
              <div className={styles.ledgerAmount}>
                {row.estimated && (
                  <Badge tone="warning" size="sm">
                    {t("tripWorkspace.budget.estimated", "Estimated")}
                  </Badge>
                )}
                <span>{formatBudgetAmount(row.amount, row.currency || budget.currency)}</span>
              </div>
            </li>
          ))}
          {ledger.length === 0 && (
            <li className={styles.ledgerRow}>
              <div>
                <strong>{t("tripWorkspace.budget.ledgerEmpty", "Расходов пока нет")}</strong>
                <span>{t("tripWorkspace.budget.ledgerEmptyHint", "Добавьте первую трату, и она появится здесь")}</span>
              </div>
            </li>
          )}
        </ul>
      </Modal>

      <Modal
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        title={t("tripWorkspace.budget.balances.settleUp", "Рассчитаться")}
        subtitle={t("tripWorkspace.budget.settleHint", "Отправим напоминание участникам с ненулевым балансом")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setSettleOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={handleSettleConfirm}>
              {t("tripWorkspace.budget.settleConfirm", "Отправить запрос")}
            </Button>
          </div>
        }
      >
        <ul className={styles.balanceList}>
          {budget.balances
            .filter((b) => b.amount !== 0)
            .map((item) => (
              <li key={item.id} className={styles.balanceRowStatic}>
                <Avatar src={item.avatar} name={item.name} size="sm" />
                <span>{item.name}</span>
                <span className={item.amount > 0 ? styles.balancePositive : styles.balanceNegative}>
                  {formatBalanceAmount(item.amount, budget.currency)}
                </span>
              </li>
            ))}
        </ul>
      </Modal>

      <Modal
        open={!!categoryDetail}
        onClose={() => setCategoryDetail(null)}
        title={categoryDetail ? t(categoryDetail.labelKey, categoryDetail.fallback) : undefined}
        footer={
          categoryDetail && (
            <div className={styles.modalFooter}>
              <Button variant="outline" onClick={() => setCategoryDetail(null)}>
                {t("common.close", "Закрыть")}
              </Button>
              <Button
                variant="primary"
                disabled={savingBudget}
                onClick={() => void handleSaveCategoryLimit()}
              >
                {t("tripWorkspace.budget.saveLimit", "Сохранить лимит")}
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
              label={t("tripWorkspace.budget.categoryLimitLabel", "Лимит категории")}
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
              {t("tripWorkspace.budget.addToCategory", "Добавить расход")}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
