"use client";

import { ThemeProvider } from "@/contexts/ThemeContext";

/** Global theme context for all (app) routes — prevents SSR crashes in auth/onboarding shells. */
export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>;
}
