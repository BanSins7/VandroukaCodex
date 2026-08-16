import { motion } from "motion/react";
import { Link } from "react-router-dom";
import { ArrowRight, Map, CheckCircle2, Ticket } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocalizedPath } from "../lib/locale";

export default function FlowSection() {
  const { t } = useTranslation();
  const { href: localizedPath } = useLocalizedPath();
  const steps = [
    {
      title: t("flow.steps.places.title"),
      description: t("flow.steps.places.description"),
      icon: <Map className="w-8 h-8 text-black" />
    },
    {
      title: t("flow.steps.route.title"),
      description: t("flow.steps.route.description"),
      icon: <CheckCircle2 className="w-8 h-8 text-black" />
    },
    {
      title: t("flow.steps.travel.title"),
      description: t("flow.steps.travel.description"),
      icon: <Ticket className="w-8 h-8 text-black" />
    }
  ];

  return (
    <section className="w-full bg-white py-14 sm:py-20 md:py-28 px-3 sm:px-6 lg:px-20 relative z-10">
      <div className="max-w-[1440px] mx-auto flex flex-col items-center">
        {/* Title */}
        <h2 className="text-[32px] sm:text-[40px] md:text-[60px] lg:text-[80px] leading-tight font-black uppercase tracking-tighter text-black mb-12 sm:mb-20 text-center">
          {t("flow.title")} <span className="text-black drop-shadow-[0_0_15px_rgba(203,247,109,0.3)]">{t("flow.titleAccent")}</span>
        </h2>

        {/* 3 Steps Horizontally */}
        <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12 mb-24 relative">
          {/* Connecting line */}
          <div className="hidden md:block absolute top-[44px] left-[15%] right-[15%] h-px border-t border-dashed border-black/10 z-0"></div>

          {steps.map((step, index) => (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.2, duration: 0.6 }}
              viewport={{ once: true }}
              key={index} 
              className="bg-white p-5 sm:p-10 rounded-3xl border border-black/5 relative z-10 flex flex-col items-center text-center hover:border-black/10 hover:-translate-y-2 hover:shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] transition-all duration-500 group"
            >
              <div className="bg-white w-20 h-20 md:w-24 md:h-24 rounded-full flex flex-col items-center justify-center mb-8 border border-black/5 shadow-xl shadow-black/5 group-hover:scale-110 group-hover:border-black/50 transition-all duration-500">
                {step.icon}
              </div>
              <h3 className="text-xl md:text-2xl font-bold uppercase text-black mb-4 tracking-tight">
                {step.title}
              </h3>
              <p className="text-gray-600 font-light leading-relaxed">
                {step.description}
              </p>
            </motion.div>
          ))}
        </div>

        {/* Text and Button below */}
        <div className="flex flex-col items-center text-center max-w-2xl mx-auto">
          <p className="text-black/80 font-light text-lg md:text-xl mb-10 leading-relaxed">
            {t("flow.description")}
          </p>
          <Link to={localizedPath("/events")} className="inline-flex w-full sm:w-auto items-center justify-center gap-3 bg-black hover:bg-neutral-800 text-white font-extrabold uppercase tracking-widest text-sm py-4 px-5 sm:px-10 rounded-full transition-all drop-shadow-lg scale-100 hover:scale-105 group">
            {t("flow.cta")}
            <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </div>
    </section>
  );
}
