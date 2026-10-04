"use client";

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
    <div className={`${styles.pageFull} ${styles.aboutPage}`}>
      <section className={styles.aboutHero}>
        <div className={styles.aboutHeroLabel}>
          <Globe size={14} /> {t("aboutPage.label")}
        </div>
        <h1 className={styles.aboutHeroTitle}>{cmsPage?.title || t("aboutPage.title")}</h1>
        <p className={styles.aboutHeroSubtitle}>{cmsPage?.subtitle || t("aboutPage.subtitle")}</p>
      </section>

      {cmsBlocksEnabled ? (
        <div className={styles.aboutCmsPanel}>
          <CmsPageBlocks blocks={cmsPage?.blocks} />
        </div>
      ) : cmsBodyEnabled ? (
        <div className={styles.aboutCmsPanel}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      ) : (
        <>
          <section className={styles.aboutMission}>
            <div className={styles.aboutSectionKicker}>{t("aboutPage.label")}</div>
            <h2 className={styles.aboutSectionTitle}>{t("aboutPage.missionTitle")}</h2>
            <div className={styles.aboutMissionCopy}>
              <p>{t("aboutPage.missionText1")}</p>
              <p>{t("aboutPage.missionText2")}</p>
            </div>
          </section>

          <section className={styles.aboutFeatureGrid}>
            {features.map((feature, index) => (
              <article key={feature.title} className={styles.aboutFeatureCard}>
                <div className={styles.aboutFeatureTopline}>
                  <span className={styles.aboutFeatureIndex}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.aboutFeatureIcon}>{feature.icon}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </section>

          <section className={styles.aboutDetailGrid}>
            <article className={styles.aboutDetailCard}>
              <div className={styles.aboutDetailIcon}><Zap size={20} /></div>
              <h2>{t("aboutPage.techTitle")}</h2>
              <p>{t("aboutPage.techText")}</p>
            </article>

            <article className={styles.aboutDetailCard}>
              <div className={styles.aboutDetailIcon}><Users size={20} /></div>
              <h2>{t("aboutPage.teamTitle")}</h2>
              <div className={styles.aboutTeamList}>
                {[0, 1].map((index) => (
                  <div key={index} className={styles.aboutTeamItem}>
                    <h3>{t(`aboutPage.team.${index}.title`)}</h3>
                    <p>{t(`aboutPage.team.${index}.text`)}</p>
                  </div>
                ))}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
