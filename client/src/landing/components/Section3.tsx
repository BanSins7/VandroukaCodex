import { motion, useScroll, useTransform, useSpring, AnimatePresence, useMotionValueEvent } from "motion/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export default function Section3() {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  const [activeIndex, setActiveIndex] = useState(0);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    let index = 0;
    if (latest >= 0.85) index = 3;
    else if (latest >= 0.55) index = 2;
    else if (latest >= 0.25) index = 1;
    setActiveIndex(index);
  });

  const fillHeightTransform = useTransform(scrollYProgress, [0, 1], ["0%", "100%"]);
  const fillHeight = useSpring(fillHeightTransform, { stiffness: 200, damping: 40 });

  const features = t('section3.features', { returnObjects: true }) as any[];

  return (
    <section className="beltrip-landing-features relative w-full bg-white text-black" ref={containerRef}>
      <div className="beltrip-features-mobile">
        <h2>{t("section3.title1")} {t("section3.title2")}</h2>
        <ol>{features?.map((feature, index) => (
          <li key={index}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><div><h3>{feature.title}</h3><p>{feature.description}</p></div></li>
        ))}</ol>
      </div>
      <div className="beltrip-features-desktop h-[400vh]">
        <div className="sticky top-0 h-[100dvh] w-full flex flex-col overflow-hidden px-6 lg:px-20 max-w-[1440px] mx-auto">
          
          <div className="relative z-10 flex flex-col h-full justify-center pt-24 md:pt-32 pb-8 md:pb-12 min-h-0">
            
            {/* Header */}
            <div className="w-full mb-8 lg:mb-12 shrink-0">
              <h2 className="text-[24px] sm:text-[32px] md:text-[42px] lg:text-[56px] xl:text-[64px] leading-[1] font-black uppercase tracking-tighter text-left">
                {t('section3.title1').split('—')[0]}— <span className="text-black">{t('section3.title1').split('—')[1]}</span>
                <br className="hidden md:block"/>
                <span className="text-black">{' '}{t('section3.title2')}</span>
              </h2>
            </div>
            
            {/* Interactive Area */}
            <div className="flex flex-row flex-1 min-h-0 gap-8 md:gap-16 pb-2">
              
              {/* Left Progress Line */}
              <div className="relative w-12 md:w-24 shrink-0 flex justify-center py-[20px] md:py-[40px]">
                <div className="relative h-full w-[4px]">
                  {/* Dashed Background Line */}
                  <div className="absolute inset-y-0 -left-[1px] w-[6px] bg-[repeating-linear-gradient(to_bottom,rgba(0,0,0,0.15)_0px,rgba(0,0,0,0.15)_8px,transparent_8px,transparent_16px)]"></div>
                  
                  {/* Dashed Filled Line */}
                  <motion.div 
                    className="absolute top-0 -left-[1px] w-[6px]"
                    style={{ 
                      height: fillHeight,
                      backgroundImage: 'repeating-linear-gradient(to bottom, #000 0px, #000 8px, transparent 8px, transparent 16px)'
                    }}
                  />

                  {/* Nodes */}
                  {[0, 1, 2, 3].map((step) => {
                    const isActive = activeIndex >= step;
                    const topPercent = `${step * 33.333}%`;
                    return (
                      <div 
                        key={step} 
                        className="absolute left-[2px] -translate-x-1/2 -translate-y-1/2 z-10" 
                        style={{ top: topPercent }}
                      >
                        <div 
                          className={`w-12 h-12 md:w-20 md:h-20 rounded-full flex items-center justify-center font-black text-xl md:text-3xl transition-all duration-500 delay-75 shadow-lg ${
                            isActive 
                              ? 'bg-black text-white border-4 border-black/20'
                              : 'bg-white text-black/50 border-4 border-black/5'
                          }`}
                        >
                          {step + 1}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Content */}
              <div className="flex-1 relative flex flex-col justify-center min-h-0">
                <AnimatePresence mode="wait">
                  <motion.div 
                    key={activeIndex}
                    initial={{ opacity: 0, x: 50 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -50 }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                    className="flex flex-col h-full w-full justify-center"
                  >
                    
                    {/* Text Description */}
                    <div className="shrink-0 mb-4 md:mb-0 max-w-4xl">
                      <h3 className="text-[28px] sm:text-[36px] md:text-[48px] lg:text-[64px] xl:text-[72px] leading-[0.9] font-black uppercase tracking-tighter mb-4 md:mb-8 text-black">
                        {features?.[activeIndex]?.title}
                      </h3>
                      <p className="text-black/80 font-medium text-lg sm:text-xl md:text-3xl lg:text-4xl leading-relaxed">
                        {features?.[activeIndex]?.description}
                      </p>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>

            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
