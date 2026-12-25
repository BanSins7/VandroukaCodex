import { useState, useEffect, useRef, type TouchEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { places } from "../data/places";
import { useTranslation } from "react-i18next";
import { withMessages } from "@/i18n/withMessages";
import { normalizeAppLocale } from "@/i18n/locales";
import { localizeLandingPlace } from "@/i18n/publicContent";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsMediaForSlot } from "@/lib/cmsSiteContent";

function Section2() {
  const { t, i18n } = useTranslation();
  const { media } = useCmsSiteContent();
  const locale = normalizeAppLocale(i18n.language);
  const localizedPlaces = places.map((place) =>
    localizeLandingPlace(place, locale),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visibleCards, setVisibleCards] = useState(3);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) setVisibleCards(1);
      else if (window.innerWidth < 1024) setVisibleCards(2);
      else setVisibleCards(3);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const maxIndex = Math.max(0, localizedPlaces.length - visibleCards);

  useEffect(() => setCurrentIndex(prev => Math.min(prev, maxIndex)), [maxIndex]);
  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    setCurrentIndex(prev => Math.max(0, Math.min(maxIndex, prev + (dx < 0 ? 1 : -1))));
  };
  const next = () => setCurrentIndex(prev => Math.min(prev + 1, maxIndex));
  const prev = () => setCurrentIndex(prev => Math.max(prev - 1, 0));

  return (
    <section className="beltrip-landing-places relative w-full min-h-screen bg-white flex flex-col justify-center py-16 md:py-24 overflow-hidden">
      {/* Subtle Background Element */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-black/10 blur-[140px] rounded-full pointer-events-none z-0"></div>

      {/* Quote Block */}
      <div className="px-6 md:px-12 mb-10 md:mb-16 w-full z-10 text-left">
        <div className="flex flex-col gap-4 md:gap-6">
          <h2 className="text-black text-[32px] md:text-[42px] lg:text-[48px] leading-[1.1] font-black uppercase tracking-tight max-w-4xl">
            {t('section2.title1')}
          </h2>
          <div className="w-12 h-1 md:w-16 md:h-1.5 bg-black"></div>
          <h2 className="text-black text-[32px] md:text-[42px] lg:text-[48px] leading-[1.1] font-black uppercase tracking-tight max-w-4xl">
            {t('section2.title2')}
          </h2>
        </div>
      </div>

      {/* Slider */}
      <div className="relative w-full overflow-hidden flex-1 flex flex-col justify-center z-10" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={() => { touchStart.current = null; }} style={{ touchAction: "pan-y" }}>
        <div
          className="flex transition-transform duration-700 ease-[cubic-bezier(0.25,1,0.5,1)]"
          style={{ transform: `translateX(-${currentIndex * (100 / visibleCards)}%)` }}
        >
          {localizedPlaces.map((place) => {
            const slot = media[`landing.place.${place.id}`];
            return (
            <div
              key={place.id}
              className="beltrip-place-card flex-none w-full md:w-1/2 lg:w-1/3 h-[52svh] min-h-[360px] max-h-[700px] md:h-[60vh] md:min-h-[400px] relative group border-r border-black/5 overflow-hidden block"
            >
              <img
                src={place.id === "braslav-lakes" ? "/braslavozera.jpg" : cmsMediaForSlot(media, `landing.place.${place.id}`, place.image)}
                className="absolute inset-0 w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105 z-0"
                alt={slot?.alt || place.title}
              />
              {place.id !== "braslav-lakes" && slot?.attribution && (
                <span className="absolute right-3 bottom-3 z-30 max-w-[75%] rounded bg-black/55 px-2 py-1 text-[10px] leading-tight text-white/85">
                  {slot.attribution}
                </span>
              )}
              {/* Subtle blue filter */}
              <div className="absolute inset-0 bg-black/10 mix-blend-color pointer-events-none z-[5]"></div>
              <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-black/40 to-black/90 pointer-events-none z-10"></div>

              <div className="absolute bottom-0 left-0 p-6 md:p-8 w-full z-20">
                <h3 className="beltrip-place-card-title text-white text-4xl md:text-5xl lg:text-6xl font-black uppercase tracking-tighter group-hover:text-white/75 transition-colors mb-2">
                  {place.title}
                </h3>
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-center gap-6 mt-10 md:mt-16 px-6 z-10">
        <button
          onClick={prev}
          aria-label={t("publicUi.previousDate")}
          disabled={currentIndex === 0}
          className="w-16 h-16 rounded-full border border-black/10 flex items-center justify-center text-black hover:bg-black hover:text-white transition-all duration-300 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-black shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <button
          onClick={next}
          aria-label={t("publicUi.nextDate")}
          disabled={currentIndex >= maxIndex}
          className="w-16 h-16 rounded-full border border-black/10 flex items-center justify-center text-black hover:bg-black hover:text-white transition-all duration-300 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-black shrink-0 cursor-pointer"
        >
          <ArrowRight className="w-6 h-6" />
        </button>
      </div>
    </section>
  );
}

export default withMessages("articles", Section2);
