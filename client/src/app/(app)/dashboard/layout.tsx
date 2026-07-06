import type { Metadata } from "next";
import { headers } from "next/headers";
import { DashboardShell } from "@/components/DashboardShell";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { createPageMetadata } from "@/lib/seo";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import ru from "@/i18n/locales/ru/translation.json";
import en from "@/i18n/locales/en/translation.json";
import be from "@/i18n/locales/be/translation.json";
import zh from "@/i18n/locales/zh/translation.json";

export async function generateMetadata(): Promise<Metadata> {
  const value = (await headers()).get("x-vandrouka-locale");
  const locale = isSupportedLocale(value) ? value : DEFAULT_LOCALE;
  const messages = { ru, en, be, zh }[locale];
  return {
    ...createPageMetadata("/dashboard", messages.nav.dashboard, messages.metadata.dashboardDescription, locale),
    robots: { index: false, follow: false },
  };
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardShell>
      <ErrorBoundary>
        {children}
      </ErrorBoundary>
    </DashboardShell>
  );
}
