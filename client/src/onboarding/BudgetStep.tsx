"use client";

import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Wallet, Infinity, Plane, Hotel, Utensils, Sparkles } from "lucide-react";
import { getOnboardingBudgetSliderBounds } from "@/lib/currencyRates";
import type { BudgetMode, BudgetCurrency, BudgetAllocation } from "./onboardingTypes";
import styles from "./BudgetStep.module.scss";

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

function formatAmount(n: number, currency?: BudgetCurrency): string {
  return n.toLocaleString("en-US", currency ? {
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
}: BudgetStepProps) {
  const { t } = useTranslation();

  const { min: sliderMin, max: sliderMax, step: sliderStep } = useMemo(
    () => getOnboardingBudgetSliderBounds(budgetCurrency),
    [budgetCurrency],
  );

  const sliderProgress = ((budgetAmount - sliderMin) / (sliderMax - sliderMin)) * 100;

  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onBudgetAmountChange(Number(e.target.value));
    },
    [onBudgetAmountChange]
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
          <div className={styles.budgetTop}>
            <span className={styles.budgetLabel}>{t("onboarding.totalBudget")}</span>
            <div className={styles.budgetRight}>
              <span className={styles.budgetAmount}>{formatAmount(budgetAmount, budgetCurrency)}</span>
            </div>
          </div>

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

          <div className={styles.sliderWrap}>
            <div className={styles.sliderTrack}>
              <div className={styles.sliderFill} style={{ width: `${sliderProgress}%` }} />
            </div>
            <input
              type="range"
              className={styles.sliderInput}
              min={sliderMin}
              max={sliderMax}
              step={sliderStep}
              value={budgetAmount}
              onChange={handleSliderChange}
              aria-label={t("onboarding.totalBudget")}
            />
            <div className={styles.sliderLabels}>
              <span>{t("onboarding.min")} {formatAmount(sliderMin, budgetCurrency)}</span>
              <span>{t("onboarding.max")} {formatAmount(sliderMax, budgetCurrency)}+</span>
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
                  <div className={styles.allocBarWrap}>
                    <div className={styles.allocBarTrack}>
                      <div className={styles.allocBarFill} style={{ width: `${item.percent}%`, background: item.color }} />
                    </div>
                  </div>
                  <span className={styles.allocPercent}>{item.percent}%</span>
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
