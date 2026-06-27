"use client";

import { Plus, RefreshCw } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Avatar, AvatarGroup, Badge, Button, Input, Modal, Select } from "@/components/ui";
import {
  DEFAULT_TRIP_BUDGET,
  formatBudgetAmount,
  type BalanceStatus,
  type BudgetCategory,
  type BudgetCategoryId,
  type TripBudgetSnapshot,
} from "@/mocks/tripBudgetMock";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { createTripBudgetExpense, saveTripBudget, useTripBudget } from "@/hooks/useTripWorkspaceSections";
import { TripBudgetSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripBudgetView.module.scss";

interface TripBudgetViewProps {
  tripId: string;
}

const CURRENCIES = ["USD", "EUR", "BYN"] as const;

type BudgetExpense = {
  id: string;
  title: string;
  categoryId: BudgetCategoryId;
  amount: number;
  currency: string;
  createdAt: string;
};

type ApiBudget = {
  currency?: string;
  total_budget?: number;
  total_spent?: number;
  traveler_count?: number;
  categories?: Array<{ id: string; spent: number; limit: number }>;
  balances?: TripBudgetSnapshot["balances"];
  expenses?: Array<{
    id: string;
    title: string;
    category_id?: string;
    categoryId?: string;
    amount: number;
    currency?: string;
    created_at?: string;
    createdAt?: string;
  }>;
};

function createEmptyBudget(): TripBudgetSnapshot {
  return {
    currency: "USD",
    totalBudget: 0,
    totalSpent: 0,
    travelerCount: 1,
    categories: DEFAULT_TRIP_BUDGET.categories.map((c) => ({ ...c, spent: 0, limit: 0 })),
    balances: [],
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
  const { data: apiBudget, isLoading, hasLoaded, refetch } = useTripBudget(tripId);

  const [budget, setBudget] = useState<TripBudgetSnapshot>(() => ({
    ...(isGuest ? DEFAULT_TRIP_BUDGET : createEmptyBudget()),
    categories: (isGuest ? DEFAULT_TRIP_BUDGET : createEmptyBudget()).categories.map((c) => ({ ...c })),
    balances: (isGuest ? DEFAULT_TRIP_BUDGET : createEmptyBudget()).balances.map((b) => ({ ...b })),
  }));
  const [ledger, setLedger] = useState<BudgetExpense[]>([]);

  useEffect(() => {
    if (!apiBudget || isGuest) return;
    const data = apiBudget as ApiBudget;
    const categories = data.categories ?? [];
    setBudget((prev) => ({
      ...prev,
      currency: String(data.currency ?? prev.currency),
      totalBudget: Number(data.total_budget ?? 0),
      totalSpent: Number(data.total_spent ?? 0),
      travelerCount: Math.max(1, Number(data.traveler_count ?? 1)),
      categories: prev.categories.map((c) => {
        const fromApi = categories.find((x) => x.id === c.id);
        return fromApi ? { ...c, spent: fromApi.spent, limit: fromApi.limit } : { ...c, spent: 0, limit: 0 };
      }),
      balances: data.balances ?? [],
    }));
    setLedger(
      (data.expenses ?? []).map((expense) => ({
        id: expense.id,
        title: expense.title,
        categoryId: (expense.categoryId ?? expense.category_id ?? "other") as BudgetCategoryId,
        amount: Number(expense.amount ?? 0),
        currency: expense.currency ?? data.currency ?? "USD",
        createdAt: expense.createdAt ?? expense.created_at ?? new Date().toISOString(),
      }))
    );
  }, [apiBudget, isGuest]);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [categoryDetail, setCategoryDetail] = useState<BudgetCategory | null>(null);

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState<BudgetCategoryId>("food");
  const [draftCurrency, setDraftCurrency] = useState(budget.currency);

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
            leftIcon={<RefreshCw size={15} />}
            onClick={() => {
              setDraftCurrency(budget.currency);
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

      <div className={styles.grid}>
        <section className={cn(styles.card, styles.totalCard)} data-alesya-target="budget-total">
          <div className={styles.cardHead}>
            <h2>{t("tripWorkspace.budget.totalBudget", "Общий бюджет")}</h2>
            <Badge tone={statusTone} size="sm">
              {statusBadgeLabel()}
            </Badge>
          </div>

          <div className={styles.totalAmount}>
            <span className={styles.totalSpent}>{formatBudgetAmount(budget.totalSpent, budget.currency)}</span>
            <span className={styles.totalLimit}>/ {formatBudgetAmount(budget.totalBudget, budget.currency)}</span>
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
          <div className={styles.categoryList}>
            {budget.categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                currency={budget.currency}
                onClick={() => setCategoryDetail(category)}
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
      </div>

      {/* Add expense */}
      <Modal
        open={addExpenseOpen}
        onClose={() => setAddExpenseOpen(false)}
        title={t("tripWorkspace.budget.addExpense", "Добавить расход")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setAddExpenseOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={handleSaveExpense}>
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

      {/* Currency */}
      <Modal
        open={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        title={t("tripWorkspace.budget.changeCurrency", "Сменить валюту")}
        footer={
          <div className={styles.modalFooter}>
            <Button variant="outline" onClick={() => setCurrencyOpen(false)}>
              {t("common.cancel", "Отмена")}
            </Button>
            <Button variant="primary" onClick={handleSaveCurrency}>
              {t("common.save", "Сохранить")}
            </Button>
          </div>
        }
      >
        <Select
          label={t("tripWorkspace.budget.currencyLabel", "Валюта отображения")}
          value={draftCurrency}
          onChange={(e) => setDraftCurrency(e.target.value)}
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </Modal>

      {/* Ledger */}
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
                <span>{new Date(row.createdAt).toLocaleDateString()}</span>
              </div>
              <span>{formatBudgetAmount(row.amount, row.currency || budget.currency)}</span>
            </li>
          ))}
          {ledger.length === 0 && (
            <li className={styles.ledgerRow}>
              <div>
                <strong>{t("tripWorkspace.budget.ledgerEmpty", "Расходов пока нет")}</strong>
                <span>{t("tripWorkspace.budget.ledgerEmptyHint", "Добавьте первую трату, и она появится здесь")}</span>
              </div>
              <span>{formatBudgetAmount(0, budget.currency)}</span>
            </li>
          )}
        </ul>
      </Modal>

      {/* Settle */}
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

      {/* Category detail */}
      <Modal
        open={!!categoryDetail}
        onClose={() => setCategoryDetail(null)}
        title={categoryDetail ? t(categoryDetail.labelKey, categoryDetail.fallback) : undefined}
        footer={
          categoryDetail && (
            <Button variant="primary" block leftIcon={<Plus size={15} />} onClick={() => {
              openAddExpense(categoryDetail.id);
              setCategoryDetail(null);
            }}>
              {t("tripWorkspace.budget.addToCategory", "Добавить расход")}
            </Button>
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
                  width: `${Math.min(100, Math.round((categoryDetail.spent / categoryDetail.limit) * 100))}%`,
                }}
              />
            </div>
            <p className={styles.categoryDetailHint}>
              {t("tripWorkspace.budget.categoryDetailHint", "Нажмите «Добавить расход», чтобы записать трату в эту категорию.")}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
