"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ChevronUp, ChevronDown, ChevronDown as ChevronDropdown, ArrowLeft } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { allEvents, CATEGORIES, eventsForCalendarSelectionAcrossYears, isAnnualSourceEvent, eventDateConfirmedForYear, annualEventDateNotice, type EventCategoryId } from "../data/eventsData";
import { useCmsEvents } from "../lib/cmsContent";
import { localizeEvent, localizedEventCategory } from "@/i18n/publicContent";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale, withLocale } from "@/i18n/locales";
import { useLandingCalendar } from "../lib/useLandingCalendar";
import { useLandingDateSwipe } from "../lib/useLandingDateSwipe";

const ITEM_HEIGHT = 100;
const WHEEL_STEP_DELAY_MS = 300;

export default function Events() {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const localeTag = BROWSER_LOCALE_TAGS[locale];
  const cmsEvents = useCmsEvents(allEvents);
  const {
    yearDays,
    todayIndex,
    scrollIndex,
    setScrollIndex,
    currentMonth,
    months,
    weekday,
    scrollToMonth: selectMonth,
  } = useLandingCalendar(localeTag);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<EventCategoryId[]>([]);
  const lastWheelStepAt = useRef(0);
  const dateSwipe = useLandingDateSwipe(setScrollIndex, yearDays.length);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();

    // Match the corrected landing calendar: one deliberate date step per
    // wheel gesture interval so mouse wheels and touchpads do not race ahead.
    const now = Date.now();
    if (now - lastWheelStepAt.current < WHEEL_STEP_DELAY_MS) return;
    if (e.deltaY === 0) return;
    lastWheelStepAt.current = now;

    if (e.deltaY > 0) {
      setScrollIndex((prev) => Math.min(yearDays.length - 1, prev + 1));
    } else {
      setScrollIndex((prev) => Math.max(0, prev - 1));
    }
  }, [setScrollIndex, yearDays.length]);

  const timelineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  const scrollToMonth = (monthIndex: number) => {
    selectMonth(monthIndex);
    setIsDropdownOpen(false);
  };

  const toggleCategory = (cat: EventCategoryId) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((value) => value !== cat) : [...prev, cat],
    );
  };

  // The date wheel is the event selector. The source year stays internal;
  // the public calendar matches events by the selected month/day.
  const visibleDate = yearDays[scrollIndex]?.value ?? new Date();
  const sourceEvents = cmsEvents.filter((event) => event.status !== "draft");
  const selection = eventsForCalendarSelectionAcrossYears(sourceEvents, visibleDate, selectedCategories, 9);
  const events = selection.events.map((event) => localizeEvent(event, locale));

  return (
    <div data-beltrip-page="events" className="flex min-h-screen flex-col bg-white font-sans text-black">
      <Header />

      <main className="relative z-10 w-full flex-1 px-4 pb-16 pt-24 md:px-6 md:py-32">
        <div className="mx-auto w-full">
          <div className="mb-12">
            <Link
              href={withLocale("/", locale)}
              className="mb-8 inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest transition-colors hover:text-black"
            >
              <ArrowLeft className="h-4 w-4" /> {t("events.backHome")}
            </Link>
            <h1 className="mb-8 text-4xl font-black uppercase tracking-tight text-black md:text-[80px]">
              {t("events.allTitle")}
            </h1>

            <div className="mt-8 flex flex-wrap gap-2 md:gap-3">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  className={`rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-widest transition-all duration-300 md:px-4 md:text-sm ${
                    selectedCategories.includes(cat)
                      ? "border-black bg-black text-white shadow-[0_0_15px_rgba(0,0,0,0.2)]"
                      : "border-black/10 bg-transparent text-black hover:border-black/50"
                  }`}
                >
                  {localizedEventCategory(cat, locale)}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-12 flex w-full flex-col items-start gap-8 md:mt-16 lg:flex-row lg:gap-16">
            <div className="relative flex w-full shrink-0 flex-col items-center lg:w-[300px] lg:items-start">
              <div className="relative z-20 mb-6 w-full md:mb-8">
                <button
                  aria-label={t("publicUi.chooseMonth")}
                  aria-expanded={isDropdownOpen}
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  className="relative flex h-14 w-full items-center justify-end overflow-hidden rounded-full border border-black/10 bg-white/50 px-8 backdrop-blur-md transition-colors hover:border-black/50 md:h-16"
                >
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={currentMonth}
                      initial={{ y: 10, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -10, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute left-8 text-xl font-bold md:text-2xl"
                    >
                      {months[currentMonth]}
                    </motion.span>
                  </AnimatePresence>
                  <ChevronDropdown className={`h-6 w-6 transition-transform ${isDropdownOpen ? "rotate-180" : ""}`} />
                </button>

                <AnimatePresence>
                  {isDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="absolute left-0 top-full mt-2 w-full overflow-hidden rounded-2xl border border-black/10 bg-white py-2 shadow-lg"
                    >
                      <div className="no-scrollbar max-h-[300px] overflow-y-auto">
                        {months.map((month, idx) => (
                          <button
                            key={idx}
                            onClick={() => scrollToMonth(idx)}
                            className={`w-full px-6 py-3 text-left transition-colors hover:bg-black/5 ${currentMonth === idx ? "font-bold text-black" : "text-black"}`}
                          >
                            {month}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="beltrip-date-selector flex items-center gap-3 md:gap-4">
                <div className="beltrip-date-arrow-controls mr-2 flex h-[280px] flex-col justify-between gap-3 text-black/30 md:mr-4 md:h-[500px] md:gap-8">
                  <button
                    aria-label={t("publicUi.previousDate")}
                    onClick={() => setScrollIndex((prev) => Math.max(0, prev - 1))}
                    className="p-2 transition-colors hover:text-black"
                  >
                    <ChevronUp className="h-8 w-8 md:h-10 md:w-10" />
                  </button>
                  <button
                    aria-label={t("publicUi.nextDate")}
                    onClick={() => setScrollIndex((prev) => Math.min(yearDays.length - 1, prev + 1))}
                    className="p-2 transition-colors hover:text-black"
                  >
                    <ChevronDown className="h-8 w-8 md:h-10 md:w-10" />
                  </button>
                </div>

                <div
                  ref={timelineRef}
                  onTouchStart={dateSwipe.onTouchStart}
                  onTouchEnd={dateSwipe.onTouchEnd}
                  onTouchCancel={dateSwipe.onTouchCancel}
                  style={{ touchAction: "pan-x" }}
                  className="beltrip-date-wheel relative flex h-[280px] w-28 justify-center overflow-hidden md:h-[500px] md:w-32"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-white to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-gradient-to-t from-white to-transparent" />
                  <div className="pointer-events-none absolute left-0 right-0 top-1/2 z-0 h-[100px] -translate-y-1/2 border-y border-black/10" />

                  <motion.div className="absolute w-full" style={{ top: "50%", marginTop: -ITEM_HEIGHT / 2 }}>
                    {yearDays.map((day) => {
                      const diff = day.index - scrollIndex;
                      if (Math.abs(diff) > 4) return null;
                      const isActive = diff === 0;

                      return (
                        <motion.div
                          key={day.index}
                          initial={false}
                          animate={{
                            y: diff * ITEM_HEIGHT,
                            scale: isActive ? 1.2 : 0.9,
                            opacity: isActive ? 1 : Math.max(0.1, 1 - Math.abs(diff) * 0.3),
                          }}
                          className="absolute left-0 right-0 flex h-[100px] cursor-pointer flex-col items-center justify-center font-medium"
                          role="button"
                        tabIndex={isActive ? 0 : -1}
                        aria-label={day.value.toLocaleDateString(localeTag, { day: "numeric", month: "long" })}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setScrollIndex(day.index); } }}
                        onClick={() => setScrollIndex(day.index)}
                          aria-current={day.index === todayIndex ? "date" : undefined}
                          title={day.index === todayIndex ? t("events.today") : undefined}
                        >
                          <span className={`event-date-number -mb-3 text-5xl leading-none md:text-6xl ${isActive ? "event-date-number--active" : ""}`}>
                            {day.date < 10 ? `0${day.date}` : day.date}
                          </span>
                          <span className="beltrip-date-weekday text-sm uppercase text-gray-600 md:text-base">{weekday(day.value)}</span>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                </div>
              </div>
            </div>

            <div className="w-full flex-1">
              <div className="beltrip-event-cards grid max-w-[1320px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 md:gap-6">
                <AnimatePresence mode="popLayout" initial={false}>
                  {events.map((event) => (
                    <motion.div
                      layout="position"
                      key={event.id}
                      data-events-motion-card=""
                      initial={{ opacity: 0, y: 14, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.97 }}
                      transition={{
                        layout: {
                          duration: 0.34,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        opacity: { duration: 0.2 },
                        y: {
                          duration: 0.28,
                          ease: [0.22, 1, 0.36, 1],
                        },
                        scale: {
                          duration: 0.28,
                          ease: [0.22, 1, 0.36, 1],
                        },
                      }}
                      className="min-w-0"
                    >
                      <Link
                      href={withLocale(`/event/${event.id}`, locale)}
                      className="group relative block aspect-square h-full w-full overflow-hidden rounded-3xl bg-neutral-100 transition-transform duration-300 md:hover:-translate-y-2"
                    >
                      {event.image ? (
                        <img
                          src={event.image}
                          alt={event.title}
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-black" role="img" aria-label={t("publicUi.photoUnavailable")} />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />

                      <div className="absolute left-4 top-4 right-4 z-10 md:left-5 md:top-5 md:right-5">
                        <span className="inline-flex max-w-full rounded-full border border-white/40 bg-white/20 px-4 py-1.5 text-[10px] font-medium uppercase tracking-wider text-white backdrop-blur-md md:text-xs">
                          {event.category}
                        </span>
                          {isAnnualSourceEvent(event) && !eventDateConfirmedForYear(event, visibleDate.getFullYear()) ? (
                            <span className="beltrip-annual-date-badge mt-2 block w-fit rounded-full border border-white/30 bg-black/55 px-3 py-1 text-[10px] font-semibold text-white">
                              {annualEventDateNotice(locale)}
                            </span>
                          ) : null}
                      </div>

                      <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                        <h3 className="max-w-[94%] font-sans text-xl font-semibold leading-[1.12] tracking-normal text-white transition-colors group-hover:text-white/85 md:text-[22px]">
                          {event.title}
                        </h3>
                      </div>
                      </Link>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
