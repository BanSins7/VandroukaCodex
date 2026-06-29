import type { Metadata } from "next";
import { headers } from "next/headers";
import { createPageMetadata } from "@/lib/seo";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import OnboardingClient from "./OnboardingClient";

export const metadata: Metadata = {
  ...createPageMetadata("/onboarding", "Onboarding", "Set up your trip with Vandrouka"),
  robots: { index: false, follow: false },
};

export default async function OnboardingPage() {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-vandrouka-locale");
  const locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;

  return <OnboardingClient initialLocale={locale} />;
}
