"use client";

import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Wallet, Infinity, Plane, Hotel, Utensils, Sparkles } from "lucide-react";
import { getOnboardingBudgetSliderBounds } from "@/lib/currencyRates";
import type { BudgetMode, BudgetCurrency, BudgetAllocation } from "./onboardingTypes";
import styles from "./BudgetStep.module.scss";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale } from "@/i18n/locales";

interface BudgetStepProps {
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetCurrency: BudgetCurrency;
  budgetAllocation: BudgetAllocation;
  onBudgetModeChange: (mode: BudgetMode) => void;
  onBudgetAmountChange: (amount: number) => void;
  onBudgetCurrencyChange: (currency: BudgetCurrency) => void;
  onBudgetAllocationChange: (allocation: BudgetAllocation) => void;
}

const CURRENCIES: BudgetCurrency[] = ["BYN", "RUB", "USD", "EUR"];

function formatAmount(n: number, currency: BudgetCurrency | undefined, locale: string): string {
  return n.toLocaleString(BROWSER_LOCALE_TAGS[normalizeAppLocale(locale)], currency ? {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  } : undefined);
}

export function BudgetStep({
  budgetMode,
  budgetAmount,
  budgetCurrency,
  budgetAllocation,
  onBudgetModeChange,
  onBudgetAmountChange,
  onBudgetCurrencyChange,
  onBudgetAllocationChange,
}: BudgetStepProps) {
  const { t, i18n } = useTranslation();

  const { min: budgetMin, max: budgetMax, step: budgetStep } = useMemo(
    () => getOnboardingBudgetSliderBounds(budgetCurrency),
    [budgetCurrency],
  );

  const handleBudgetAmountChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const parsed = Number(e.target.value);
      onBudgetAmountChange(
        Number.isFinite(parsed)
          ? Math.min(budgetMax, Math.max(budgetMin, parsed))
          : budgetMin,
      );
    },
    [budgetMax, budgetMin, onBudgetAmountChange],
  );

  const handleAllocationChange = useCallback(
    (key: keyof BudgetAllocation, nextValue: number) => {
      const keys: Array<keyof BudgetAllocation> = ["transport", "stay", "food", "fun"];
      const otherTotal = keys
        .filter((candidate) => candidate !== key)
        .reduce((sum, candidate) => sum + budgetAllocation[candidate], 0);
      const maximumForCategory = Math.max(0, 100 - otherTotal);
      const clamped = Math.min(
        maximumForCategory,
        Math.max(0, Math.round(Number.isFinite(nextValue) ? nextValue : 0)),
      );
      onBudgetAllocationChange({ ...budgetAllocation, [key]: clamped });
    },
    [budgetAllocation, onBudgetAllocationChange],
  );

  const allocationItems = [
    { key: "transport", icon: <Plane size={12} />, color: "var(--c-cat-transport)", percent: budgetAllocation.transport },
    { key: "stay", icon: <Hotel size={12} />, color: "var(--c-cat-stay)", percent: budgetAllocation.stay },
    { key: "food", icon: <Utensils size={12} />, color: "var(--c-cat-food)", percent: budgetAllocation.food },
    { key: "fun", icon: <Sparkles size={12} />, color: "var(--c-cat-fun)", percent: budgetAllocation.fun },
  ] as const;

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>
        {t("onboarding.budgetTitle")}
      </h1>

      <div className={styles.modeCards}>
        <button
          type="button"
          className={`${styles.modeCard} ${budgetMode === "use-budget" ? styles.modeCardActive : ""}`}
          onClick={() => onBudgetModeChange("use-budget")}
          aria-pressed={budgetMode === "use-budget"}
        >
          <div className={styles.modeIconWrap}>
            <Wallet size={18} />
          </div>
          <span className={styles.modeLabel}>{t("onboarding.useBudget")}</span>
        </button>

        <button
          type="button"
          className={`${styles.modeCard} ${budgetMode === "no-limit" ? styles.modeCardActive : ""}`}
          onClick={() => onBudgetModeChange("no-limit")}
          aria-pressed={budgetMode === "no-limit"}
        >
          <div className={`${styles.modeIconWrap} ${styles.modeIconGray}`}>
            <Infinity size={18} />
          </div>
          <span className={styles.modeLabel}>{t("onboarding.noBudgetLimit")}</span>
        </button>
      </div>

      {budgetMode === "use-budget" ? (
        <div className={styles.budgetCard}>
          <label className={styles.budgetTop}>
            <span className={styles.budgetLabel}>{t("onboarding.totalBudget")}</span>
            <div className={styles.amountInputWrap}>
              <input
                type="number"
                className={styles.amountInput}
                min={budgetMin}
                max={budgetMax}
                step={budgetStep}
                value={budgetAmount}
                onChange={handleBudgetAmountChange}
                inputMode="decimal"
              />
              <span>{budgetCurrency}</span>
            </div>
          </label>

          <div className={styles.currencyToggle} aria-label={t("onboarding.budgetCurrency")}>
            {CURRENCIES.map((currency) => (
              <button
                key={currency}
                type="button"
                className={`${styles.currencyOption} ${budgetCurrency === currency ? styles.currencyOptionActive : ""}`}
                onClick={() => onBudgetCurrencyChange(currency)}
                aria-pressed={budgetCurrency === currency}
              >
                {currency}
              </button>
            ))}
          </div>

          <div className={styles.amountBounds}>
            <div className={styles.sliderLabels}>
              <span>{t("onboarding.min")} {formatAmount(budgetMin, budgetCurrency, i18n.language)}</span>
              <span>{t("onboarding.max")} {formatAmount(budgetMax, budgetCurrency, i18n.language)}</span>
            </div>
          </div>

          <div className={styles.allocationSection}>
            <span className={styles.allocationLabel}>
              {t("onboarding.estimatedAllocation")}
            </span>

            <div className={styles.allocationRows}>
              {allocationItems.map((item) => (
                <div key={item.key} className={styles.allocationRow}>
                  <div className={styles.allocIcon} style={{ color: item.color }}>
                    {item.icon}
                  </div>
                  <span className={styles.allocName}>{t(`onboarding.alloc${item.key.charAt(0).toUpperCase() + item.key.slice(1)}`)}</span>
                  <label className={styles.allocInputWrap}>
                    <input
                      type="number"
                      className={styles.allocationInput}
                      min={0}
                      max={100}
                      step="1"
                      value={item.percent}
                      onChange={(event) => handleAllocationChange(item.key, Number(event.target.value))}
                      aria-label={t(`onboarding.alloc${item.key.charAt(0).toUpperCase() + item.key.slice(1)}`)}
                    />
                    <span>%</span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.noLimitCard}>
          <p className={styles.noLimitText}>
            {t("onboarding.noLimitNote")}
          </p>
        </div>
      )}
    </div>
  );
}
