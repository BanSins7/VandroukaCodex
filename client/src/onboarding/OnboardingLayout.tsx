"use client";

import { ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft } from "lucide-react";
import { IconButton, Button, ThemeToggle } from "@/components/ui";
import { OnboardingProgress } from "./OnboardingProgress";
import { OnboardingAlesyaWidget } from "@/components/alesya/OnboardingAlesyaWidget";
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
  alesyaContext?: Record<string, unknown>;
  wide?: boolean;
  extraWide?: boolean;
  fullscreen?: boolean;
  scrollFromTop?: boolean;
  hideAlesyaFab?: boolean;
}

export function OnboardingLayout({
  children,
  currentStep,
  totalSteps,
  stepLabel,
  onBack,
  onNext,
  backDisabled,
  nextDisabled,
  nextLabel,
  hideNext,
  showSkip,
  onSkip,
  skipLabel,
  alesyaContext,
  wide,
  extraWide,
  fullscreen,
  scrollFromTop,
  hideAlesyaFab,
}: OnboardingLayoutProps) {
  const { t } = useTranslation();

  const context = useMemo(() => alesyaContext ?? {}, [alesyaContext]);

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <IconButton
            icon={<ChevronLeft size={18} />}
            variant="ghost"
            size="md"
            label={t("onboarding.back")}
            onClick={onBack}
            disabled={backDisabled}
          />
          <span className={styles.brand}>Vandrouka</span>
        </div>

        {fullscreen && (
          <div className={styles.headerCenter}>
            <OnboardingProgress
              currentStep={currentStep}
              totalSteps={totalSteps}
              stepLabel={stepLabel}
            />
          </div>
        )}

        <div className={styles.headerRight}>
          <ThemeToggle />
          {showSkip && onSkip && (
            <Button variant="ghost" size="sm" onClick={onSkip}>
              {skipLabel ?? t("onboarding.skipForNow")}
            </Button>
          )}
          {!hideNext && (
            <Button
              variant="primary"
              size="sm"
              onClick={onNext}
              disabled={nextDisabled}
            >
              {nextLabel ?? t("onboarding.next")}
            </Button>
          )}
        </div>
      </header>

      <main className={`${styles.content} ${fullscreen ? styles.contentFullscreen : ""} ${extraWide ? styles.contentExtraWide : ""} ${scrollFromTop ? styles.contentScrollFromTop : ""}`}>
        {!fullscreen && (
          <div className={styles.progressWrap}>
            <OnboardingProgress
              currentStep={currentStep}
              totalSteps={totalSteps}
              stepLabel={stepLabel}
            />
          </div>
        )}
        {!fullscreen ? (
          <div className={`${styles.contentInner} ${wide ? styles.contentInnerWide : ""} ${extraWide ? styles.contentInnerExtraWide : ""}`}>
            <div className={styles.stepContent}>{children}</div>
          </div>
        ) : (
          <div className={styles.stepContent}>{children}</div>
        )}
      </main>

      {!hideAlesyaFab && (
        <OnboardingAlesyaWidget onboardingContext={context} />
      )}
    </div>
  );
}
