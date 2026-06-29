"use client";

import { ReactNode, useMemo } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Sparkles } from "lucide-react";
import { Button, IconButton, ThemeToggle } from "@/components/ui";
import { OnboardingProgress } from "@/onboarding/OnboardingProgress";
import { OnboardingAlesyaWidget } from "@/components/alesya/OnboardingAlesyaWidget";
import { AuthHeroPanel } from "./AuthHeroPanel";
import styles from "./AuthPageShell.module.scss";

export interface AuthExperienceShellProps {
  children: React.ReactNode;
  currentStep?: number;
  totalSteps?: number;
  stepLabel?: string;
  onBack?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  hideNext?: boolean;
  showSkip?: boolean;
  onSkip?: () => void;
  skipLabel?: string;
  backDisabled?: boolean;
  hideAlesyaFab?: boolean;
  alesyaContext?: Record<string, unknown>;
  wide?: boolean;
}

export function AuthExperienceShell({
  children,
  currentStep,
  totalSteps,
  stepLabel,
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  hideNext,
  showSkip,
  onSkip,
  skipLabel,
  backDisabled,
  hideAlesyaFab,
  alesyaContext,
  wide,
}: AuthExperienceShellProps) {
  const { t } = useTranslation();
  const isWizard = currentStep != null && totalSteps != null && stepLabel != null;
  const context = useMemo(() => alesyaContext ?? {}, [alesyaContext]);

  return (
    <main className={styles.page}>
      <AuthHeroPanel />

      <div className={styles.formPanel}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            {onBack ? (
              <IconButton
                icon={<ChevronLeft size={18} />}
                variant="ghost"
                size="md"
                label={t("onboarding.back")}
                onClick={onBack}
                disabled={backDisabled}
              />
            ) : (
              <span className={styles.headerSpacer} />
            )}
            <Link href="/" className={styles.mobileLogo}>
              <Sparkles size={18} />
              <span>Vandrouka</span>
            </Link>
          </div>

          <div className={styles.headerRight}>
            <ThemeToggle />
            {showSkip && onSkip && (
              <Button variant="ghost" size="sm" onClick={onSkip}>
                {skipLabel ?? t("onboarding.skipForNow")}
              </Button>
            )}
            {isWizard && !hideNext && onNext && (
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

        {isWizard && (
          <div className={styles.progressWrap}>
            <OnboardingProgress
              currentStep={currentStep}
              totalSteps={totalSteps}
              stepLabel={stepLabel}
            />
          </div>
        )}

        <div className={`${styles.content} ${wide ? styles.contentWide : ""}`}>
          <div className={`${styles.formCard} ${wide ? styles.formCardWide : ""}`}>
            {children}
          </div>
        </div>
      </div>

      {!hideAlesyaFab && (
        <OnboardingAlesyaWidget onboardingContext={context} />
      )}
    </main>
  );
}

/** @deprecated Use AuthExperienceShell — kept for backward compatibility */
export function AuthPageShell({ children }: { children: React.ReactNode }) {
  return <AuthExperienceShell>{children}</AuthExperienceShell>;
}

export { styles as authPageStyles };
