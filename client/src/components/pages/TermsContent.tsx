"use client";

import { useTranslation } from "react-i18next";
import styles from "./PublicPage.module.scss";

export function TermsContent() {
  const { t } = useTranslation();
  const date = t("legal.dateValue");
  const email = t("legal.emailLegal");

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("legal.documents")}</div>
        <h1 className={styles.heroTitle}>{t("terms.title")}</h1>
        <p className={styles.heroMeta}>
          {t("legal.lastUpdated", { date })}
        </p>
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s1Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s1Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s2Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s2Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s3Title")}</h2>
          <ul className={styles.list}>
            <li>{t("terms.s3Item1")}</li>
            <li>{t("terms.s3Item2")}</li>
            <li>{t("terms.s3Item3")}</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s4Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s4Intro")}</p>
          <ul className={styles.list}>
            <li>{t("terms.s4Item1")}</li>
            <li>{t("terms.s4Item2")}</li>
            <li>{t("terms.s4Item3")}</li>
            <li>{t("terms.s4Item4")}</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s5Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s5Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s6Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s6Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s7Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s7Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s8Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s8Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s9Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s9Text", { email })}</p>
        </div>
      </div>
    </div>
  );
}
