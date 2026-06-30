import { motion } from "motion/react";
import { Link } from "react-router-dom";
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
    <section className="relative h-[85svh] min-h-[600px] w-full flex flex-col justify-end items-start overflow-hidden pb-16 md:pb-20 lg:pb-24">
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

      <div className="relative z-20 px-6 lg:px-20 w-full mt-16 md:mt-24 lg:mt-32">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="max-w-5xl"
        >
          <h1 className="text-[36px] sm:text-[50px] md:text-[72px] leading-[0.9] font-black tracking-tight mb-8 text-left drop-shadow-2xl">
            <span className="text-[#6495ED] uppercase inline-block mb-1">
              {t("hero.discover")}{" "}
              <span className="inline-block align-middle h-[6px] w-12 md:w-16 bg-[#6495ED] ml-4 hidden sm:inline-block shadow-sm" />
            </span>
            <span className="text-white uppercase block mt-1">{t("hero.inspire")}</span>
            <span className="text-white uppercase block mt-1">
              <span className="italic font-serif text-[#6495ED] font-normal lowercase tracking-normal pr-4 drop-shadow-[0_0_10px_rgba(100,149,237,0.3)]">
                {t("hero.hundreds")}
              </span>
              {t("hero.new")}
            </span>
            <span className="text-white uppercase block pt-4 md:pt-6 mb-10 md:mb-14">{t("hero.discoveries")}</span>
          </h1>
          <Link
            to="/events"
            className="inline-block bg-gradient-to-r from-[#8AB4F8] to-[#6495ED] hover:opacity-90 text-white font-extrabold uppercase tracking-widest text-sm md:text-base py-4 px-10 rounded-full transition-all drop-shadow-lg scale-100 hover:scale-105"
          >
            {t("hero.plan")}
          </Link>
        </motion.div>
      </div>

      <div className="hidden lg:flex absolute top-1/2 left-10 -translate-y-1/2 flex-col gap-12 z-20">
        <div className="w-px h-24 bg-gradient-to-b from-[#6495ED] to-transparent" />
        <div className="[writing-mode:vertical-rl] text-[10px] tracking-[0.5em] uppercase text-white/80 font-bold">
          Est. 2026
        </div>
      </div>
    </section>
  );
}
