"use client";

import { useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Wallet, Infinity, Plane, Hotel, Utensils, Sparkles } from "lucide-react";
import type { BudgetMode, BudgetAllocation } from "./onboardingTypes";
import styles from "./BudgetStep.module.scss";

interface BudgetStepProps {
  budgetMode: BudgetMode;
  budgetAmount: number;
  budgetAllocation: BudgetAllocation;
  onBudgetModeChange: (mode: BudgetMode) => void;
  onBudgetAmountChange: (amount: number) => void;
  onBudgetAllocationChange: (allocation: BudgetAllocation) => void;
}

const DEFAULT_ALLOCATION: BudgetAllocation = {
  transport: 30,
  stay: 45,
  food: 15,
  fun: 10,
};

const SUMMER_ALLOCATION: BudgetAllocation = {
  transport: 25,
  stay: 40,
  food: 15,
  fun: 20,
};

const SLIDER_MIN = 500;
const SLIDER_MAX = 10000;
const SLIDER_STEP = 100;

function formatAmount(n: number): string {
  return n.toLocaleString("en-US");
}

export function BudgetStep({
  budgetMode,
  budgetAmount,
  budgetAllocation,
  onBudgetModeChange,
  onBudgetAmountChange,
  onBudgetAllocationChange,
}: BudgetStepProps) {
  const { t } = useTranslation();
  const [summerAdjusted, setSummerAdjusted] = useState(false);

  const sliderProgress = ((budgetAmount - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)) * 100;

  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onBudgetAmountChange(Number(e.target.value));
    },
    [onBudgetAmountChange]
  );

  const handleSummerAdjust = useCallback(() => {
    onBudgetAllocationChange(summerAdjusted ? DEFAULT_ALLOCATION : SUMMER_ALLOCATION);
    setSummerAdjusted((v) => !v);
  }, [summerAdjusted, onBudgetAllocationChange]);

  const allocationItems = [
    { key: "transport", icon: <Plane size={14} />, color: "#7A9CA8", percent: budgetAllocation.transport },
    { key: "stay", icon: <Hotel size={14} />, color: "#8A5A78", percent: budgetAllocation.stay },
    { key: "food", icon: <Utensils size={14} />, color: "#B07A5A", percent: budgetAllocation.food },
    { key: "fun", icon: <Sparkles size={14} />, color: "#A07A98", percent: budgetAllocation.fun },
  ] as const;

  return (
    <div className={styles.outer}>
      <div className={styles.main}>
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
              <Wallet size={22} />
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
              <Infinity size={22} />
            </div>
            <span className={styles.modeLabel}>{t("onboarding.noBudgetLimit")}</span>
          </button>
        </div>

        {budgetMode === "use-budget" ? (
          <div className={styles.budgetCard}>
            <div className={styles.budgetTop}>
              <span className={styles.budgetLabel}>{t("onboarding.totalBudget")}</span>
              <div className={styles.budgetRight}>
                <span className={styles.currencyLabel}>BYN</span>
                <span className={styles.budgetAmount}>{formatAmount(budgetAmount)}</span>
              </div>
            </div>

            <div className={styles.sliderWrap}>
              <div className={styles.sliderTrack}>
                <div className={styles.sliderFill} style={{ width: `${sliderProgress}%` }} />
              </div>
              <input
                type="range"
                className={styles.sliderInput}
                min={SLIDER_MIN}
                max={SLIDER_MAX}
                step={SLIDER_STEP}
                value={budgetAmount}
                onChange={handleSliderChange}
                aria-label={t("onboarding.totalBudget")}
              />
              <div className={styles.sliderLabels}>
                <span>{t("onboarding.min")} {SLIDER_MIN}</span>
                <span>{t("onboarding.max")} {formatAmount(SLIDER_MAX)}+</span>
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

      <div className={styles.helperBubble}>
        <div className={styles.helperAvatar}>A</div>
        <div className={styles.helperContent}>
          <p className={styles.helperText}>{t("onboarding.budgetHelperText")}</p>
          <button
            type="button"
            className={styles.helperBtn}
            onClick={handleSummerAdjust}
          >
            {summerAdjusted ? t("onboarding.resetBudget") : t("onboarding.adjustForSummer")}
          </button>
        </div>
      </div>
    </div>
  );
}
