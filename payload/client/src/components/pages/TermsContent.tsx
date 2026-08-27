"use client";

import { Trans, useTranslation } from "react-i18next";
import { useCmsPage, hasCmsBody, hasCmsBlocks } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

const ACCOUNT_ITEMS = ["s3Item1", "s3Item2", "s3Item3"] as const;
const USE_ITEMS = ["s4Item1", "s4Item2", "s4Item3", "s4Item4"] as const;

export function TermsContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("terms");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const cmsBlocksEnabled = hasCmsBlocks(cmsPage);
  const legalEmail = t("legal.emailLegal");

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("legal.documents")}</div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("terms.title")}</h1>
        <p className={styles.heroMeta}>{t("legal.lastUpdated", { date: t("legal.dateValue") })}</p>
      </div>

      {cmsBlocksEnabled ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : cmsBodyEnabled ? (
        <div className={styles.prose}>
          {cmsPage?.subtitle && <p className={styles.heroSubtitle}>{cmsPage.subtitle}</p>}
          <CmsRichText value={cmsPage?.body} />
        </div>
      ) : (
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
            {ACCOUNT_ITEMS.map((key) => <li key={key}>{t(`terms.${key}`)}</li>)}
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("terms.s4Title")}</h2>
          <p className={styles.sectionText}>{t("terms.s4Intro")}</p>
          <ul className={styles.list}>
            {USE_ITEMS.map((key) => <li key={key}>{t(`terms.${key}`)}</li>)}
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
          <p className={styles.sectionText}>
            <Trans
              i18nKey="terms.s9Text"
              values={{ email: legalEmail }}
              components={{ email: <a href={`mailto:${legalEmail}`} /> }}
            />
          </p>
        </div>
      </div>
      )}
    </div>
  );
}
