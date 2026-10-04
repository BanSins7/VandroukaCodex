"use client";

import { Trans, useTranslation } from "react-i18next";
import { useCmsPage, hasCmsBody, hasCmsBlocks } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import styles from "./PublicPage.module.scss";

const DATA_ITEMS = ["s2Item1", "s2Item2", "s2Item3", "s2Item4"] as const;
const USAGE_ITEMS = ["s3Item1", "s3Item2", "s3Item3", "s3Item4"] as const;
const RIGHTS_ITEMS = ["s6Item1", "s6Item2", "s6Item3", "s6Item4"] as const;

export function PrivacyContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("privacy");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const cmsBlocksEnabled = hasCmsBlocks(cmsPage);
  const { settings } = useCmsSiteContent();
  const privacyEmail = settings.privacyEmail || t("legal.emailPrivacy");

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("legal.documents")}</div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("privacy.title")}</h1>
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
          <h2 className={styles.sectionTitle}>{t("privacy.s1Title")}</h2>
          <p className={styles.sectionText}>{t("privacy.s1Text")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s2Title")}</h2>
          <ul className={styles.list}>
            {DATA_ITEMS.map((key) => <li key={key}>{t(`privacy.${key}`)}</li>)}
          </ul>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s3Title")}</h2>
          <ul className={styles.list}>
            {USAGE_ITEMS.map((key) => <li key={key}>{t(`privacy.${key}`)}</li>)}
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
            {RIGHTS_ITEMS.map((key) => <li key={key}>{t(`privacy.${key}`)}</li>)}
          </ul>
          <p className={styles.sectionText}>
            <Trans
              i18nKey="privacy.s6Text"
              values={{ email: privacyEmail }}
              components={{ email: <a href={`mailto:${privacyEmail}`} /> }}
            />
          </p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("privacy.s7Title")}</h2>
          <p className={styles.sectionText}>
            <Trans
              i18nKey="privacy.s7Text"
              values={{ email: privacyEmail }}
              components={{ email: <a href={`mailto:${privacyEmail}`} /> }}
            />
          </p>
        </div>
      </div>
      )}
    </div>
  );
}
