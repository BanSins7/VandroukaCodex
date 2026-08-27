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

  useEffect(() => {
    setVideoSrc(
      isWinterMonth(new Date().getMonth())
        ? settings.heroWinterVideo
        : settings.heroSummerVideo,
    );
  }, [settings.heroSummerVideo, settings.heroWinterVideo]);

  return (
    <section className="relative h-[58svh] min-h-[420px] w-full overflow-hidden md:h-[85svh] md:min-h-[600px]" aria-label={t("hero.ariaLabel")}>
      <div className="absolute inset-0 z-0">
        <video
          key={videoSrc}
          src={videoSrc}
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-black/40 z-10 block" />
      </div>
    </section>
  );
}
