import { headers } from "next/headers";
import { createRequestPageMetadata } from "@/lib/seo";
import { DEFAULT_LOCALE, isSupportedLocale } from "@/i18n/locales";
import OnboardingClient from "./OnboardingClient";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/onboarding", "onboarding.tripTypeTitle", "onboarding.tripTypeSubtitle")),
    robots: { index: false, follow: false },
  };
}

export default async function OnboardingPage() {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-vandrouka-locale");
  const locale = isSupportedLocale(headerLocale) ? headerLocale : DEFAULT_LOCALE;

  return <OnboardingClient initialLocale={locale} />;
}
