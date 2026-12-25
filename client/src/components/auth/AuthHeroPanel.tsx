"use client";

import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { catalogLanguage } from "@/lib/catalogLocalization";
import { cmsMediaForSlot } from "@/lib/cmsSiteContent";
import styles from "./AuthHeroPanel.module.scss";

const ROTATING_PLACES = [
  {
    name: { ru: "Дворец Булгаков в Жиличах", be: "Палац Булгакаў у Жылічах", en: "Bulgak Palace in Zhilichi", zh: "日利奇布尔加克宫" },
    region: { ru: "Могилёвская область", be: "Магілёўская вобласць", en: "Mogilev Region", zh: "莫吉廖夫州" },
  },
  {
    name: { ru: "Костёл Святой Троицы в Гервятах", be: "Касцёл Святой Тройцы ў Гервятах", en: "Holy Trinity Church in Gervyaty", zh: "格尔维亚蒂圣三一教堂" },
    region: { ru: "Гродненская область", be: "Гродзенская вобласць", en: "Grodno Region", zh: "格罗德诺州" },
  },
  {
    name: { ru: "Дворец Пусловских в Коссово", be: "Палац Пуслоўскіх у Косаве", en: "Puslowski Palace in Kossovo", zh: "科索沃普斯洛夫斯基宫" },
    region: { ru: "Брестская область", be: "Брэсцкая вобласць", en: "Brest Region", zh: "布列斯特州" },
  },
  {
    name: { ru: "Ружанский дворец", be: "Ружанскі палац", en: "Ruzhany Palace", zh: "鲁扎内宫" },
    region: { ru: "Брестская область", be: "Брэсцкая вобласць", en: "Brest Region", zh: "布列斯特州" },
  },
  {
    name: { ru: "Гольшанский замок", be: "Гальшанскі замак", en: "Golshany Castle", zh: "戈尔沙内城堡" },
    region: { ru: "Гродненская область", be: "Гродзенская вобласць", en: "Grodno Region", zh: "格罗德诺州" },
  },
  {
    name: { ru: "Кревский замок", be: "Крэўскі замак", en: "Kreva Castle", zh: "克雷沃城堡" },
    region: { ru: "Гродненская область", be: "Гродзенская вобласць", en: "Grodno Region", zh: "格罗德诺州" },
  },
];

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

  const language = catalogLanguage(i18n.language);
  const place = ROTATING_PLACES[placeIndex];
  const backgroundMedia = media["auth.hero.background"];
  const backgroundImage = cmsMediaForSlot(media, "auth.hero.background", "/images/belarus-lakes-hero.png");

  return (
    <aside className={styles.hero} aria-hidden="true">
      <div className={styles.heroBg} style={{ backgroundImage: `url("${backgroundImage.replace(/"/g, "%22")}")` }} />
      {backgroundMedia?.attribution && <span className={styles.attribution}>{backgroundMedia.attribution}</span>}
      <div className={styles.heroContent}>
        <div className={styles.logo}>
          <img src="/beltrip-logo.png" alt="BELTRIP" />
        </div>
        <div className={styles.copy}>
          <h2 className={styles.title}>{t("auth.heroTitle")}</h2>
          <p className={styles.sub}>{t("auth.heroSub")}</p>
        </div>
        <div className={styles.placeCard} key={placeIndex}>
          <MapPin size={16} className={styles.placeIcon} />
          <div>
            <p className={styles.placeName}>{place.name[language]}</p>
            <p className={styles.placeRegion}>{place.region[language]}</p>
          </div>
        </div>
        <p className={styles.stats}>{t("auth.heroPlaces")}</p>
      </div>
    </aside>
  );
}
