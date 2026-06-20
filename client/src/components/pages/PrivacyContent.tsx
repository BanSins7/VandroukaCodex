"use client";

import { useTranslation } from "react-i18next";
import styles from "./PublicPage.module.scss";

export function PrivacyContent() {
  const { t } = useTranslation();
  const date = t("legal.dateValue");
  const email = t("legal.emailPrivacy");

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("legal.documents")}</div>
        <h1 className={styles.heroTitle}>{t("privacy.title")}</h1>
        <p className={styles.heroMeta}>
          {t("legal.lastUpdated", { date })}
        </p>
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s1Title")}</h2>
          <p className={styles.sectionText}>{t("privacy.s1Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s2Title")}</h2>
          <ul className={styles.list}>
            <li>{t("privacy.s2Item1")}</li>
            <li>{t("privacy.s2Item2")}</li>
            <li>{t("privacy.s2Item3")}</li>
            <li>{t("privacy.s2Item4")}</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s3Title")}</h2>
          <ul className={styles.list}>
            <li>{t("privacy.s3Item1")}</li>
            <li>{t("privacy.s3Item2")}</li>
            <li>{t("privacy.s3Item3")}</li>
            <li>{t("privacy.s3Item4")}</li>
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s4Title")}</h2>
          <p className={styles.sectionText}>{t("privacy.s4Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s5Title")}</h2>
          <p className={styles.sectionText}>{t("privacy.s5Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s6Title")}</h2>
          <ul className={styles.list}>
            <li>{t("privacy.s6Item1")}</li>
            <li>{t("privacy.s6Item2")}</li>
            <li>{t("privacy.s6Item3")}</li>
            <li>{t("privacy.s6Item4")}</li>
          </ul>
          <p className={styles.sectionText}>
            {t("privacy.s6Text", { email })}
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s7Title")}</h2>
          <p className={styles.sectionText}>
            {t("privacy.s7TextLine1", { email })}
            <br />
            {t("privacy.s7TextLine2")}
          </p>
        </div>
      </div>
    </div>
  );
}
