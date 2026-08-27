"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import { MapPin, Sparkles, Users, Shield, Zap, Globe } from "lucide-react";
import { useCmsPage, hasCmsBody, hasCmsBlocks } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

const FEATURE_ICONS = [
  <Sparkles key="ai" size={20} />,
  <MapPin key="map" size={20} />,
  <Users key="group" size={20} />,
  <Shield key="escort" size={20} />,
  <Zap key="quick" size={20} />,
  <Globe key="belarus" size={20} />,
];

export function AboutContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("about");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const cmsBlocksEnabled = hasCmsBlocks(cmsPage);
  const features = FEATURE_ICONS.map((icon, index) => ({
    icon,
    title: t(`aboutPage.features.${index}.title`),
    text: t(`aboutPage.features.${index}.text`),
  }));

  return (
    <div className={styles.pageFull}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <Globe size={13} /> {t("aboutPage.label")}
        </div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("aboutPage.title")}</h1>
        <p className={styles.heroSubtitle}>{cmsPage?.subtitle || t("aboutPage.subtitle")}</p>
      </div>

      {cmsBlocksEnabled ? (
        <CmsPageBlocks blocks={cmsPage?.blocks} />
      ) : cmsBodyEnabled ? (
        <div className={styles.prose}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      ) : (
        <>
      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("aboutPage.missionTitle")}</h2>
          <p className={styles.sectionText}>{t("aboutPage.missionText1")}</p>
          <p className={styles.sectionText}>{t("aboutPage.missionText2")}</p>
        </div>
      </div>

      <div className={styles.cardsGrid}>
        {features.map((feature) => (
          <div key={feature.title} className={styles.card}>
            <div className={styles.cardIcon}>{feature.icon}</div>
            <h3 className={styles.cardTitle}>{feature.title}</h3>
            <p className={styles.cardText}>{feature.text}</p>
          </div>
        ))}
      </div>

      <div className={styles.prose}>
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("aboutPage.techTitle")}</h2>
          <p className={styles.sectionText}>{t("aboutPage.techText")}</p>
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{t("aboutPage.teamTitle")}</h2>
          {[0, 1].map((index) => (
            <div key={index} className={styles.section}>
              <h3 className={styles.cardTitle}>{t(`aboutPage.team.${index}.title`)}</h3>
              <p className={styles.sectionText}>{t(`aboutPage.team.${index}.text`)}</p>
            </div>
          ))}
        </div>
      </div>

        </>
      )}

      <div className={styles.cta}>
        <h2 className={styles.ctaTitle}>{t("aboutPage.ctaTitle")}</h2>
        <p className={styles.ctaText}>{t("aboutPage.ctaText")}</p>
        <Link href="/planner" className={styles.ctaBtn}>
          <Sparkles size={16} /> {t("aboutPage.ctaButton")}
        </Link>
      </div>
    </div>
  );
}
