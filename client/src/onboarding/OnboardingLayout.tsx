"use client";

import { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { X, Sparkles } from "lucide-react";
import { IconButton, Button } from "@/components/ui";
import { OnboardingProgress } from "./OnboardingProgress";
import styles from "./OnboardingLayout.module.scss";

interface OnboardingLayoutProps {
  children: ReactNode;
  currentStep: number;
  totalSteps: number;
  stepLabel: string;
  onBack: () => void;
  onNext: () => void;
  onSaveExit: () => void;
  backDisabled?: boolean;
  nextDisabled?: boolean;
  nextLabel?: string;
  hideNext?: boolean;
  showSkip?: boolean;
  onSkip?: () => void;
  skipLabel?: string;
}

export function OnboardingLayout({
  children,
  currentStep,
  totalSteps,
  stepLabel,
  onBack,
  onNext,
  onSaveExit,
  backDisabled,
  nextDisabled,
  nextLabel,
  hideNext,
  showSkip,
  onSkip,
  skipLabel,
}: OnboardingLayoutProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <IconButton
            icon={<X size={18} />}
            variant="ghost"
            size="md"
            label={t("onboarding.close")}
            onClick={onSaveExit}
          />
          <span className={styles.brand}>Vandrouka</span>
        </div>

        <div className={styles.headerCenter}>
          <OnboardingProgress
            currentStep={currentStep}
            totalSteps={totalSteps}
            stepLabel={stepLabel}
          />
        </div>

        <div className={styles.headerRight}>
          <Button variant="ghost" size="sm" onClick={onSaveExit}>
            {t("onboarding.saveExit")}
          </Button>
        </div>
      </header>

      <main className={styles.content}>{children}</main>

      {!hideNext && (
        <footer className={styles.footer}>
          <div className={styles.footerLeft}>
            <Button
              variant="secondary"
              size="md"
              onClick={onBack}
              disabled={backDisabled}
              leftIcon={
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
            >
              {t("onboarding.back")}
            </Button>
          </div>

          {showSkip && onSkip && (
            <div className={styles.footerCenter}>
              <Button variant="ghost" size="md" onClick={onSkip}>
                {skipLabel ?? t("onboarding.skipForNow")}
              </Button>
            </div>
          )}

          <div className={styles.footerRight}>
            <Button
              variant="primary"
              size="md"
              onClick={onNext}
              disabled={nextDisabled}
              rightIcon={
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
            >
              {nextLabel ?? t("onboarding.next")}
            </Button>
          </div>
        </footer>
      )}

      <button
        type="button"
        className={styles.fab}
        aria-label={t("onboarding.aiHelper")}
        onClick={() => console.log("[onboarding] AI helper tapped")}
      >
        <Sparkles size={20} />
        <span className={styles.fabDot} aria-hidden />
      </button>
    </div>
  );
}
