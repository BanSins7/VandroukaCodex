"use client";

import { ReactNode, useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Sparkles } from "lucide-react";
import { IconButton, Button, ThemeToggle } from "@/components/ui";
import { OnboardingProgress } from "./OnboardingProgress";
import { OnboardingAlesya } from "./OnboardingAlesya";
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
  hideAlesyaFab?: boolean;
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
  alesyaContext,
  wide,
  extraWide,
  fullscreen,
  hideAlesyaFab,
}: OnboardingLayoutProps) {
  const { t } = useTranslation();
  const [alesyaOpen, setAlesyaOpen] = useState(false);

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
          <Button variant="ghost" size="sm" onClick={onSaveExit}>
            {t("onboarding.saveExit")}
          </Button>
        </div>
      </header>

      <main className={`${styles.content} ${fullscreen ? styles.contentFullscreen : ""} ${extraWide ? styles.contentExtraWide : ""}`}>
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

      {!hideNext && (
        <footer className={`${styles.footer} ${fullscreen ? styles.footerFullscreen : ""}`}>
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

      {!hideAlesyaFab && (
        <>
          <button
            type="button"
            className={styles.fab}
            aria-label={t("onboarding.alesyaOpen")}
            onClick={() => setAlesyaOpen(true)}
          >
            <Sparkles size={20} />
            <span className={styles.fabDot} aria-hidden />
          </button>

          <OnboardingAlesya
            open={alesyaOpen}
            onClose={() => setAlesyaOpen(false)}
            onboardingContext={context}
          />
        </>
      )}
    </div>
  );
}
