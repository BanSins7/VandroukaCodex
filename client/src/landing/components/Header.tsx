"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isSupportedLocale, type AppLocale } from "@/i18n/locales";
import { useLocaleController } from "@/i18n/useLocaleController";
import { platformAuthUrl, platformPageUrl, platformPlannerUrl } from "../lib/platformUrl";

export default function Header() {
  const { t, i18n } = useTranslation();
  const { settings } = useCmsSiteContent();
  const { changeLocale, pendingLocale } = useLocaleController();
  const currentLocale = isSupportedLocale(i18n.resolvedLanguage)
    ? i18n.resolvedLanguage
    : isSupportedLocale(i18n.language)
      ? i18n.language
      : DEFAULT_LOCALE;
  const authUrl = platformAuthUrl(currentLocale);
  const plannerUrl = platformPlannerUrl(currentLocale);
  const homeUrl = platformPageUrl("/", currentLocale);

  return (
    <header className="fixed top-0 left-0 w-full z-50 flex items-center justify-between gap-2 px-2.5 py-3 sm:px-6 sm:py-6 lg:px-12 border-b border-white/20 shadow-[0_4px_30px_rgba(0,0,0,0.05)] backdrop-blur-md bg-white/40 transition-all duration-300">
      <Link href={homeUrl} className="flex min-w-0 items-center gap-2 cursor-pointer group" aria-label={settings.siteName}>
        <img
          src={settings.logoUrl}
          alt={`${settings.siteName} — ${t("publicUi.brandDescription")}`}
          className="beltrip-header-logo block max-w-[112px] object-contain sm:max-w-[190px]"
        />
      </Link>

      <div className="beltrip-header-actions flex min-w-0 items-center">
        <a href={plannerUrl} className="beltrip-header-planner text-black text-sm font-bold hover:text-black/70 transition-colors hidden md:block">
          {t("header.planner")}
        </a>
        <div className="beltrip-language-wrap">
          <select
            id="landing-language"
            value={currentLocale}
            disabled={pendingLocale !== null}
            onChange={(event) => void changeLocale(event.target.value as AppLocale)}
            className="beltrip-language-select rounded-full border border-black/15 bg-white/75 px-2 py-2 text-xs font-bold text-black sm:px-3"
            aria-label={t("languageSwitcher.title")}
            style={{ appearance: "none", WebkitAppearance: "none" }}
          >
            {SUPPORTED_LOCALES.map((code) => (
              <option key={code} value={code}>
                {code === "ru" ? "Русский" : code === "be" ? "Беларуская" : code === "en" ? "English" : "简体中文"}
              </option>
            ))}
          </select>
          <ChevronDown className="beltrip-language-chevron" size={18} aria-hidden />
        </div>
        <a href={authUrl} className="beltrip-header-login shrink-0 rounded-full bg-black px-3 py-2 text-xs font-bold text-white transition-all hover:bg-neutral-800 sm:px-5 sm:text-sm">
          {t("header.login")}
        </a>
      </div>
    </header>
  );
}
