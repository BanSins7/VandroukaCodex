"use client";

import { Construction } from "lucide-react";
import { useTranslation } from "react-i18next";
import styles from "./TripSectionPlaceholder.module.scss";

interface TripSectionPlaceholderProps {
  section: string;
}

export function TripSectionPlaceholder({ section }: TripSectionPlaceholderProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.placeholder}>
      <div className={styles.icon}>
        <Construction size={32} />
      </div>
      <h2>{t(`tripWorkspace.empty.${section}`, t("tripWorkspace.empty.default", "Скоро"))}</h2>
      <p>{t("tripWorkspace.empty.description", "Этот раздел появится в следующих обновлениях.")}</p>
    </div>
  );
}
