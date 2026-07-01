"use client";

import { useTranslation } from "react-i18next";
import { Check, Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_LOCALE,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  isSupportedLocale,
  withLocale,
  type AppLocale,
} from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import styles from "./LanguageSwitcher.module.scss";

const languages = SUPPORTED_LOCALES.map((code) => ({ code, ...LOCALE_LABELS[code] }));

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const updateProfile = useProfileStore((state) => state.updateProfile);
  const currentLanguage = isSupportedLocale(i18n.resolvedLanguage)
    ? i18n.resolvedLanguage
    : isSupportedLocale(i18n.language)
      ? i18n.language
      : DEFAULT_LOCALE;

  const changeLanguage = (lng: AppLocale) => {
    i18n.changeLanguage(lng);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    document.cookie = `${LANGUAGE_COOKIE_KEY}=${lng};path=/;max-age=31536000;samesite=lax`;
    if (isAuthenticated && !isGuest) {
      updateProfile({ language: lng });
    }
    router.replace(withLocale(window.location.pathname + window.location.search + window.location.hash, lng));
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <Globe size={20} aria-hidden />
        <span>{t("languageSwitcher.title")}</span>
      </div>
      <div className={styles.languages} aria-label={t("languageSwitcher.title")}>
        {languages.map((lang) => {
          const selected = currentLanguage === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => changeLanguage(lang.code)}
              className={`${styles.langButton} ${selected ? styles.active : ""}`}
              aria-pressed={selected}
              aria-label={t("languageSwitcher.optionAria", { language: lang.name })}
            >
              <span className={styles.flag}>{lang.flag}</span>
              <span className={styles.name}>{lang.name}</span>
              {selected && (
                <span className={styles.check}>
                  <Check size={14} aria-hidden />
                  <span className="sr-only">{t("languageSwitcher.selected")}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
