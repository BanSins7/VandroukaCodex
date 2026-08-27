"use client";

import { useTranslation } from "react-i18next";
import { hasCmsBody, hasCmsBlocks, useCmsPage } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

const SECTIONS = ["methods", "order", "activation", "refund", "receipt", "requisites"] as const;

export function PaymentInfoContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("payment-info");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const cmsBlocksEnabled = hasCmsBlocks(cmsPage);

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>{t("paymentInfo.label")}</div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("paymentInfo.title")}</h1>
        <p className={styles.heroSubtitle}>{cmsPage?.subtitle || t("paymentInfo.subtitle")}</p>
      </div>

      {cmsBlocksEnabled ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : cmsBodyEnabled ? (
        <div className={styles.prose}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      ) : (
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
      )}
    </div>
  );
}
