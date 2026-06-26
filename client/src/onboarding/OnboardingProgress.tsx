"use client";

import { useTranslation } from "react-i18next";
import styles from "./OnboardingProgress.module.scss";

interface OnboardingProgressProps {
  currentStep: number;
  totalSteps: number;
  stepLabel: string;
}

export function OnboardingProgress({
  currentStep,
  totalSteps,
  stepLabel,
}: OnboardingProgressProps) {
  const { t } = useTranslation();
  const progress = (currentStep / totalSteps) * 100;

  return (
    <div className={styles.wrapper}>
      <span className={styles.stepInfo}>
        {t("onboarding.stepOf", { current: currentStep, total: totalSteps })}
      </span>
      <div className={styles.track} role="progressbar" aria-valuenow={currentStep} aria-valuemin={1} aria-valuemax={totalSteps}>
        <div className={styles.fill} style={{ width: `${progress}%` }} />
      </div>
      <span className={styles.stepLabel}>{stepLabel}</span>
    </div>
  );
}
