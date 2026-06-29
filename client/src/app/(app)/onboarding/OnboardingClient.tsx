"use client";

import { useEffect } from "react";
import { ThemeProvider } from "@/contexts/ThemeContext";
import i18n from "@/i18n/config";
import type { AppLocale } from "@/i18n/locales";
import { OnboardingFlow } from "@/onboarding/OnboardingFlow";

interface OnboardingClientProps {
  initialLocale: AppLocale;
}

export default function OnboardingClient({ initialLocale }: OnboardingClientProps) {
  if (i18n.language !== initialLocale) {
    void i18n.changeLanguage(initialLocale);
  }

  useEffect(() => {
    if (i18n.language !== initialLocale) {
      void i18n.changeLanguage(initialLocale);
    }
  }, [initialLocale]);

  return (
    <ThemeProvider>
      <OnboardingFlow />
    </ThemeProvider>
  );
}
