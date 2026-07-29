"use client";

import { useEffect, useState } from "react";
import { Sparkles, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { TOP_BELARUS_ATTRACTIONS } from "@/constants/attractions";
import { localizeAttraction } from "@/i18n/publicContent";
import styles from "./AuthHeroPanel.module.scss";

const ROTATING_PLACES = TOP_BELARUS_ATTRACTIONS.slice(0, 6);

export function AuthHeroPanel() {
  const { t, i18n } = useTranslation();
  const [placeIndex, setPlaceIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPlaceIndex((current) => (current + 1) % ROTATING_PLACES.length);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  const place = localizeAttraction(ROTATING_PLACES[placeIndex], i18n.language);

  return (
    <aside className={styles.hero} aria-hidden="true">
      <div className={styles.heroBg} />
      <div className={styles.heroContent}>
        <div className={styles.logo}>
          <Sparkles size={28} />
          <span>Vandrouka</span>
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
