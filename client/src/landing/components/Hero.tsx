"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";

function isWinterMonth(month: number): boolean {
  return month === 11 || month === 0 || month === 1;
}

export default function Hero() {
  const { t } = useTranslation();
  const { settings } = useCmsSiteContent();
  const [videoSrc, setVideoSrc] = useState(settings.heroSummerVideo);
  const [videoFailed, setVideoFailed] = useState(false);
  const [preferStillImage, setPreferStillImage] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ?? false;
      setPreferStillImage(media.matches || saveData);
    };
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    setVideoFailed(false);
    setVideoSrc(
      isWinterMonth(new Date().getMonth())
        ? settings.heroWinterVideo
        : settings.heroSummerVideo,
    );
  }, [settings.heroSummerVideo, settings.heroWinterVideo]);

  return (
    <section className="beltrip-landing-hero relative h-[58svh] min-h-[420px] w-full overflow-hidden md:h-[85svh] md:min-h-[600px]" aria-label={t("hero.ariaLabel")}>
      <div className="absolute inset-0 z-0">
        {videoFailed || preferStillImage ? (
          <img
            src="/images/belarus-lakes-hero.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <video
            key={videoSrc}
            src={videoSrc}
            autoPlay
            preload="none"
            poster="/images/belarus-lakes-hero.png"
            loop
            muted
            playsInline
            onError={() => setVideoFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-black/40 z-10 block" />
      </div>
      <img className="beltrip-mobile-hero-logo" src={settings.logoUrl} alt="BELTRIPPLANNER" />
    </section>
  );
}
