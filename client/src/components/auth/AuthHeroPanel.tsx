"use client";

import { useEffect, useState } from "react";
import { Sparkles, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TOP_BELARUS_ATTRACTIONS } from "@/constants/attractions";
import { localizeAttraction } from "@/i18n/publicContent";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsMediaForSlot } from "@/lib/cmsSiteContent";
import styles from "./AuthHeroPanel.module.scss";

const ROTATING_PLACES = TOP_BELARUS_ATTRACTIONS.slice(0, 6);

export function AuthHeroPanel() {
  const { t, i18n } = useTranslation();
  const { media } = useCmsSiteContent();
  const [placeIndex, setPlaceIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPlaceIndex((current) => (current + 1) % ROTATING_PLACES.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  const place = localizeAttraction(ROTATING_PLACES[placeIndex], i18n.language);
  const backgroundMedia = media["auth.hero.background"];
  const backgroundImage = cmsMediaForSlot(media, "auth.hero.background", "/images/belarus-lakes-hero.png");

  return (
    <aside className={styles.hero} aria-hidden="true">
      <div className={styles.heroBg} style={{ backgroundImage: `url("${backgroundImage.replace(/"/g, "%22")}")` }} />
      {backgroundMedia?.attribution && <span className={styles.attribution}>{backgroundMedia.attribution}</span>}
      <div className={styles.heroContent}>
        <div className={styles.logo}>
          <Sparkles size={28} />
          <span>BELTRIP</span>
        </div>
        <div className={styles.copy}>
          <h2 className={styles.title}>{t("auth.heroTitle")}</h2>
          <p className={styles.sub}>{t("auth.heroSub")}</p>
        </div>
        <div className={styles.placeCard} key={place.id}>
          <MapPin size={16} className={styles.placeIcon} />
          <div>
            <p className={styles.placeName}>{place.name}</p>
            <p className={styles.placeRegion}>{place.region}</p>
          </div>
        </div>
        <p className={styles.stats}>{t("auth.heroPlaces")}</p>
      </div>
    </aside>
  );
}
