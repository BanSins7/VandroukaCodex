import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { allEvents } from "../data/eventsData";
import { useCmsEvents } from "../lib/cmsContent";
import { localizeEvent } from "@/i18n/publicContent";
import { normalizeAppLocale, withLocale } from "@/i18n/locales";

export default function EventDetail({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const cmsEvents = useCmsEvents(allEvents);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const sourceEvent = id ? cmsEvents.find((item) => item.id === id) : null;
  const event = sourceEvent ? localizeEvent(sourceEvent, locale) : null;

  if (!event) {
    return (
      <div className="bg-white min-h-screen text-black flex items-center justify-center">
        <h1 className="text-2xl">{t("event.notFound")}</h1>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen text-black font-sans flex flex-col">
      <Header />
      
      <main className="flex-1 w-full pt-24 md:pt-32 pb-24">
        
        {/* Top Image Banner */}
        <div className="w-full h-[50vh] min-h-[400px] relative">
          <img 
            src={event.image} 
            alt={event.title} 
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/40 to-transparent"></div>
        </div>

        {/* Content Area */}
        <div className="w-full max-w-[1200px] mx-auto px-4 md:px-6 relative -mt-24">
          
          <Link href={withLocale("/events", locale)} className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest hover:text-black transition-colors mb-8 relative z-10 drop-shadow-md">
            <ArrowLeft className="w-4 h-4" /> {t("event.back")}</Link>

          <div className="bg-white border border-black/5 rounded-3xl p-6 md:p-12 relative z-10 backdrop-blur-sm">
            
            <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
              <div>
                <span className="bg-transparent border border-black/10 text-black/80 text-[10px] md:text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider mb-6 inline-block">
                  {event.category}
                </span>
                <h1 className="text-[36px] md:text-[56px] lg:text-[72px] leading-[0.9] font-black uppercase tracking-tight text-black break-words max-w-2xl">
                  {event.title}
                </h1>
              </div>
              
              <Link 
                href={withLocale("/auth", locale)}
                className="flex items-center gap-2 font-bold px-6 py-3 rounded-full transition-all uppercase tracking-widest text-xs md:text-sm shrink-0 border bg-transparent text-black border-black/10 hover:border-black hover:text-black"
              >
                <Plus className="w-4 h-4" />
                {t("event.add")}</Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-16 mt-8 md:mt-16">
              <div className="lg:col-span-2">
                <h3 className="text-xl md:text-2xl font-bold uppercase text-black mb-6">{t("event.about")}</h3>
                <p className="text-black/80 text-base md:text-lg leading-relaxed font-normal max-w-3xl">
                  {event.description}
                </p>
              </div>
              
              <div className="space-y-8 bg-white p-8 md:p-10 rounded-2xl border border-black/5">
                <div>
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">{t("event.location")}</h4>
                  <p className="text-lg md:text-xl font-bold text-black leading-tight">{event.location || t("event.locationUnknown")}</p>
                </div>
                <div>
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">{t("event.price")}</h4>
                  <p className="text-lg md:text-xl text-black font-bold uppercase tracking-widest">{event.price || t("event.free")}</p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
