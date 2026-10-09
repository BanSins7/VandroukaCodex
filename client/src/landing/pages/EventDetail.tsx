"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ExternalLink, Mail, MapPin, Phone, Plus, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { allEvents, isAnnualSourceEvent, annualEventDateNotice } from "../data/eventsData";
import { useCmsEvents } from "../lib/cmsContent";
import { localizeEvent } from "@/i18n/publicContent";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale, withLocale } from "@/i18n/locales";
import { formatEventDate } from "../lib/calendar";
import { useTripsStore } from "@/store/tripsStore";
import { addCalendarEventToTrip, eventHasRouteCoordinates } from "@/lib/calendarEventRoute";
import { showToast } from "@/lib/toast";

export default function EventDetail({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const cmsEvents = useCmsEvents(allEvents);
  const activeTripId = useTripsStore((state) => state.activeTrip);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const sourceEvent = id ? cmsEvents.find((item) => item.id === id) : null;
  const event = sourceEvent ? localizeEvent(sourceEvent, locale) : null;
  const formattedDate = event ? formatEventDate(event, BROWSER_LOCALE_TAGS[locale]) : "";
  const officialLink = event?.link && /^https?:\/\//i.test(event.link) ? event.link : null;
  const mapLink = eventHasRouteCoordinates(sourceEvent)
    ? `https://yandex.ru/maps/?pt=${event.longitude},${event.latitude}&z=14&l=map`
    : null;

  const addToRoute = async () => {
    if (!sourceEvent || !eventHasRouteCoordinates(sourceEvent) || adding) {
      return;
    }
    if (!activeTripId) {
      showToast.info("Сначала выберите поездку, в маршрут которой нужно добавить событие.");
      return;
    }

    setAdding(true);
    try {
      await addCalendarEventToTrip(sourceEvent, activeTripId);
      showToast.success(
        t("tripWorkspace.route.nearbySuggestion.added", { name: sourceEvent.title }),
      );
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_OUTSIDE_TRIP") {
        showToast.info("Дата данного выпуска не входит в поездку. Для другого года уточните расписание мероприятия.");
      } else {
        showToast.error(t("tripWorkspace.route.nearbySuggestion.addError"));
      }
    } finally {
      setAdding(false);
    }
  };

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
          {event.image ? (
            <img
              src={event.image}
              alt={event.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-black" aria-label="Фото отсутствует" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/40 to-transparent"></div>
        </div>

        {/* Content Area */}
        <div className="w-full max-w-[1200px] mx-auto px-4 md:px-6 relative -mt-24">

          <Link href={withLocale("/events", locale)} className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest hover:text-black transition-colors mb-8 relative z-10 drop-shadow-md">
            <ArrowLeft className="w-4 h-4" /> {t("event.back")}</Link>

          <div className="bg-white border border-black/5 rounded-3xl p-6 md:p-12 relative z-10 backdrop-blur-sm">

            <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
              <div>
                <div className="mb-6 flex flex-wrap gap-2">
                  <span className="bg-transparent border border-black/10 text-black/80 text-[10px] md:text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider inline-block">
                    {event.category}
                  </span>
                  {isAnnualSourceEvent(sourceEvent) ? (
                    <span className="bg-neutral-100 border border-black/10 text-black/60 text-[10px] md:text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider inline-block">
                      {annualEventDateNotice(locale)}
                    </span>
                  ) : event.status === "archived" ? (
                    <span className="bg-neutral-100 border border-black/10 text-black/60 text-[10px] md:text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider inline-block">
                      {t("event.archive", { defaultValue: "Архив" })}
                    </span>
                  ) : null}
                </div>
                <h1 className="text-[36px] md:text-[56px] lg:text-[72px] leading-[0.9] font-black uppercase tracking-tight text-black break-words max-w-2xl">
                  {event.title}
                </h1>
              </div>
              {sourceEvent && eventHasRouteCoordinates(sourceEvent) ? (
                <button
                  type="button"
                  onClick={() => void addToRoute()}
                  disabled={adding}
                  className="flex items-center gap-2 font-bold px-6 py-3 rounded-full transition-all uppercase tracking-widest text-xs md:text-sm shrink-0 border bg-transparent text-black border-black/10 hover:border-black hover:text-black disabled:opacity-40 disabled:cursor-wait"
                >
                  <Plus className="w-4 h-4" />
                  {adding
                    ? t("common.loading")
                    : t("tripWorkspace.locations.addToRoute")}
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-16 mt-8 md:mt-16">
              <div className="lg:col-span-2">
                <h3 className="text-xl md:text-2xl font-bold uppercase text-black mb-6">{t("event.about")}</h3>
                <p className="text-black/80 text-base md:text-lg leading-relaxed font-normal max-w-3xl">
                  {event.description}
                </p>
              </div>

              <div className="space-y-8 bg-white p-8 md:p-10 rounded-2xl border border-black/5">
                {formattedDate ? (
                  <div>
                    <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">
                      {t("event.date", { defaultValue: "Дата" })}
                    </h4>
                    <p className="flex items-start gap-2 text-lg md:text-xl font-bold text-black leading-tight">
                      <CalendarDays className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                      <span>{formattedDate}</span>
                    </p>
                  </div>
                ) : null}
                <div>
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">{t("event.location")}</h4>
                  <p className="flex items-start gap-2 text-lg md:text-xl font-bold text-black leading-tight">
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    <span>{event.location || t("event.locationUnknown")}</span>
                  </p>
                  {mapLink ? (
                    <a href={mapLink} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest underline underline-offset-4">
                      {t("event.openMap", { defaultValue: "Открыть на карте" })}<ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  ) : null}
                </div>
                {event.organizer ? (
                  <div>
                    <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">{t("event.organizer", { defaultValue: "Организатор" })}</h4>
                    <p className="flex items-start gap-2 text-base md:text-lg font-bold text-black leading-tight"><UserRound className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /><span>{event.organizer}</span></p>
                  </div>
                ) : null}
                {event.phone ? (
                  <a href={`tel:${event.phone.replace(/[^+\d]/g, "")}`} className="flex items-center gap-2 text-sm font-semibold text-black"><Phone className="h-4 w-4" aria-hidden />{event.phone}</a>
                ) : null}
                {event.email ? (
                  <a href={`mailto:${event.email}`} className="flex items-center gap-2 text-sm font-semibold text-black break-all"><Mail className="h-4 w-4 shrink-0" aria-hidden />{event.email}</a>
                ) : null}
                {event.price ? (
                  <div>
                    <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">{t("event.price")}</h4>
                    <p className="text-lg md:text-xl text-black font-bold uppercase tracking-widest">{event.price}</p>
                  </div>
                ) : null}
                {officialLink ? (
                  <a
                    href={officialLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-full border border-black/15 px-5 py-3 text-xs font-bold uppercase tracking-widest text-black transition-colors hover:border-black"
                  >
                    {t("event.officialLink", { defaultValue: "Официальная страница" })}
                    <ExternalLink className="h-4 w-4" aria-hidden />
                  </a>
                ) : null}
              </div>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
