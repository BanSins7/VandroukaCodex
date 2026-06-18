"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { Toaster } from "@/lib/toast";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import "../i18n/config";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ThemeProvider>
        <ErrorBoundary>
          {children}
        </ErrorBoundary>
        <Toaster />
      </ThemeProvider>
    </SessionProvider>
  );
}
