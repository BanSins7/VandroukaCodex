import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const HERO_SUMMER = "/hero-summer.webm";
const HERO_WINTER = "/hero-winter.webm";

function isWinterMonth(month: number): boolean {
  return month === 11 || month === 0 || month === 1;
}

export default function Hero() {
  const { t } = useTranslation();
  const [videoSrc, setVideoSrc] = useState(HERO_SUMMER);

  useEffect(() => {
    setVideoSrc(isWinterMonth(new Date().getMonth()) ? HERO_WINTER : HERO_SUMMER);
  }, []);

  return (
    <section className="relative h-[58svh] min-h-[420px] w-full overflow-hidden md:h-[85svh] md:min-h-[600px]" aria-label={t("hero.videoLabel")}>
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
