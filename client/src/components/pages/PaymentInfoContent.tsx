"use client";

import { useTranslation } from "react-i18next";
import styles from "./PublicPage.module.scss";

const SECTIONS = ["methods", "order", "activation", "refund", "receipt", "requisites"] as const;

export function PaymentInfoContent() {
  const { t } = useTranslation();

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("paymentInfo.label")}</div>
        <h1 className={styles.heroTitle}>{t("paymentInfo.title")}</h1>
        <p className={styles.heroSubtitle}>{t("paymentInfo.subtitle")}</p>
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <p className={styles.sectionText}>{t("paymentInfo.prelaunch")}</p>
        </div>
        {SECTIONS.map((section) => (
          <div className={styles.section} key={section}>
            <h2 className={styles.sectionTitle}>{t(`paymentInfo.${section}Title`)}</h2>
            <p className={styles.sectionText}>{t(`paymentInfo.${section}Text`)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
