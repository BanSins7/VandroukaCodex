"use client";

import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { LANGUAGE_COOKIE_KEY, LANGUAGE_STORAGE_KEY, LOCALE_LABELS, SUPPORTED_LOCALES, withLocale } from "@/i18n/locales";
import styles from "./LanguageSwitcher.module.scss";

const languages = SUPPORTED_LOCALES.map((code) => ({ code, ...LOCALE_LABELS[code] }));

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const router = useRouter();

  const changeLanguage = (lng: (typeof SUPPORTED_LOCALES)[number]) => {
    i18n.changeLanguage(lng);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
    document.cookie = `${LANGUAGE_COOKIE_KEY}=${lng};path=/;max-age=31536000;samesite=lax`;
    router.replace(withLocale(window.location.pathname + window.location.search + window.location.hash, lng));
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <Globe size={20} />
        <span>Мова / Язык / Language / 语言</span>
      </div>
      <div className={styles.languages}>
        {languages.map((lang) => (
          <button
            key={lang.code}
            onClick={() => changeLanguage(lang.code)}
            className={`${styles.langButton} ${i18n.language === lang.code ? styles.active : ""}`}
          >
            <span className={styles.flag}>{lang.flag}</span>
            <span className={styles.name}>{lang.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
