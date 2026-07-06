"use client";

import { useTranslation } from "react-i18next";
import { Utensils, Castle, TreePine, Bike, Landmark, Baby, PenLine } from "lucide-react";
import type { TripGoal } from "./onboardingTypes";
import styles from "./TripGoalStep.module.scss";

interface TripGoalStepProps {
  selectedTripGoals: TripGoal[];
  customTripGoal: string;
  onSelectTripGoal: (goal: TripGoal) => void;
  onCustomTripGoalChange: (value: string) => void;
}

const GOAL_KEYS: TripGoal[] = ["gastro", "castles", "nature", "active", "culture", "family"];

const GOAL_ICONS: Record<TripGoal, React.ReactNode> = {
  gastro: <Utensils size={20} />,
  castles: <Castle size={20} />,
  nature: <TreePine size={20} />,
  active: <Bike size={20} />,
  culture: <Landmark size={20} />,
  family: <Baby size={20} />,
};

export function TripGoalStep({
  selectedTripGoals,
  customTripGoal,
  onSelectTripGoal,
  onCustomTripGoalChange,
}: TripGoalStepProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.tripGoalTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.tripGoalSubtitle")}</p>

      <div className={styles.grid}>
        {GOAL_KEYS.map((key) => {
          const isActive = selectedTripGoals.includes(key);
          return (
            <button
              key={key}
              type="button"
              className={`${styles.card} ${isActive ? styles.cardActive : ""}`}
              onClick={() => onSelectTripGoal(key)}
              aria-pressed={isActive}
            >
              <div className={styles.cardIconWrap}>
                {GOAL_ICONS[key]}
              </div>
              <span className={styles.cardTitle}>
                {t(`onboarding.tripGoal${key.charAt(0).toUpperCase() + key.slice(1)}`)}
              </span>
              <span className={styles.cardDesc}>
                {t(`onboarding.tripGoal${key.charAt(0).toUpperCase() + key.slice(1)}Desc`)}
              </span>
            </button>
          );
        })}
      </div>

      <label className={styles.customGoalBox}>
        <span className={styles.customGoalIcon} aria-hidden>
          <PenLine size={18} />
        </span>
        <span className={styles.customGoalContent}>
          <span className={styles.customGoalTitle}>
            {t("onboarding.tripGoalCustomTitle")}
          </span>
          <input
            type="text"
            className={styles.customGoalInput}
            value={customTripGoal}
            onChange={(e) => onCustomTripGoalChange(e.target.value)}
            placeholder={t("onboarding.tripGoalCustomPlaceholder")}
            maxLength={180}
          />
        </span>
      </label>
    </div>
  );
}
