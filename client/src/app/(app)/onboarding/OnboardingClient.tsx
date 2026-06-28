"use client";

import { ThemeProvider } from "@/contexts/ThemeContext";
import { OnboardingFlow } from "@/onboarding/OnboardingFlow";

export default function OnboardingClient() {
  return (
    <ThemeProvider>
      <OnboardingFlow />
    </ThemeProvider>
  );
}
