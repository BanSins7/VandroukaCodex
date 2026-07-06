import type { Metadata } from "next";
import { headers } from "next/headers";
import { SettingsScreenClient } from "@/components/screens/SettingsScreenClient";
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
  return createPageMetadata("/dashboard/settings", messages.settings.title, messages.metadata.settingsDescription, locale);
}

export default function SettingsPage() {
  return <SettingsScreenClient />;
}
