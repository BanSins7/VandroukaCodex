import { useState, useRef, useEffect, useCallback } from "react";
import { ChevronUp, ChevronDown, ChevronDown as ChevronDropdown, ArrowLeft } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { allEvents, availableEventYears, CATEGORIES, eventsForCalendarSelection, type EventCategoryId } from "../data/eventsData";
import { useCmsEvents } from "../lib/cmsEvents";
import { localizedEvent, localizedEventCategory } from "../lib/localizedContent";
import { LOCALE_TAGS, normalizeLocale, useLocalizedPath } from "../lib/locale";
import { useLandingCalendar } from "../lib/useLandingCalendar";

const ITEM_HEIGHT = 100;

export default function Events() {
  const { t, i18n } = useTranslation();
  const { href } = useLocalizedPath();
  const locale = normalizeLocale(i18n.language);
  const localeTag = LOCALE_TAGS[locale];
  const cmsEvents = useCmsEvents(allEvents);
  const {
    year,
    setYear,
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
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
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const scrollToMonth = (monthIndex: number) => {
    selectMonth(monthIndex);
    setIsDropdownOpen(false);
  };

  const toggleCategory = (cat: EventCategoryId) => {
    setSelectedCategories(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const years = availableEventYears(cmsEvents);
  const selectedDate = yearDays[scrollIndex]?.value ?? new Date(year, 0, 1, 12, 0, 0, 0);
  const selection = eventsForCalendarSelection(cmsEvents, selectedDate, selectedCategories, 8);
  const events = selection.events.map((event) => localizedEvent(event, i18n.language));
  const selectionLabel = selection.mode === "nearest"
    ? t("events.nearest", { defaultValue: "Ближайшие события" })
    : selection.mode === "broad"
      ? t("events.broadDates", { defaultValue: "События с датой, указанной периодом" })
      : selection.mode === "day"
        ? t("events.onSelectedDay", { defaultValue: "События выбранного дня" })
        : "";

  return (
    <div className="bg-white min-h-screen text-black font-sans flex flex-col">
      <Header />

      <main className="flex-1 w-full relative z-10 pt-24 pb-16 md:py-32 px-4 md:px-6">
        <div className="w-full mx-auto">

          <div className="mb-12">
            <Link to={href("/")} className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest hover:text-black transition-colors mb-8">
              <ArrowLeft className="w-4 h-4" /> {t("events.backHome")}</Link>
            <h1 className="text-4xl md:text-[80px] font-black uppercase tracking-tight text-black mb-8">
              {t("events.allTitle")}
            </h1>

            {/* Categories */}
            <div className="flex flex-wrap gap-2 md:gap-3 mt-8">
              {CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  className={`px-3 py-2 md:px-4 rounded-full border text-[11px] md:text-sm font-bold uppercase tracking-widest transition-all duration-300 ${
                    selectedCategories.includes(cat)
                      ? 'bg-black text-white border-black shadow-[0_0_15px_rgba(0,0,0,0.2)]'
                      : 'bg-transparent text-black border-black/10 hover:border-black/50'
                  }`}
                >
                  {localizedEventCategory(cat, i18n.language)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-6 lg:gap-16 items-start w-full mt-12 md:mt-16">

            {/* Timeline */}
            <div className="w-full lg:w-[300px] shrink-0 flex flex-col items-center lg:items-start relative">
            <div className="w-full mb-3 flex items-center gap-3">
              <label htmlFor="events-year" className="text-xs font-bold uppercase tracking-widest text-black/50">
                {t("events.year", { defaultValue: "Год" })}
              </label>
              <select
                id="events-year"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
                className="flex-1 h-11 rounded-full border border-black/10 bg-white px-4 font-bold outline-none hover:border-black/50"
              >
                {years.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </div>
            <div className="relative mb-6 md:mb-8 w-full z-20">
                <button
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  className="w-full h-14 md:h-16 px-8 border border-black/10 rounded-full flex items-center justify-end hover:border-black/50 transition-colors bg-white/50 backdrop-blur-md relative overflow-hidden"
                >
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={currentMonth}
                      initial={{ y: 10, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: -10, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-xl md:text-2xl font-bold absolute left-8"
                    >
                      {months[currentMonth]}
                    </motion.span>
                  </AnimatePresence>
                  <ChevronDropdown className={`w-6 h-6 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {isDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="absolute top-full left-0 w-full mt-2 bg-white border border-black/10 rounded-2xl overflow-hidden py-2"
                    >
                      <div className="max-h-[300px] overflow-y-auto no-scrollbar">
                        {months.map((m, idx) => (
                          <button
                            key={idx}
                            onClick={() => scrollToMonth(idx)}
                            className={`w-full text-left px-6 py-3 hover:bg-white/10 transition-colors ${currentMonth === idx ? 'text-black font-bold' : 'text-black'}`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

            <div className="flex gap-3 md:gap-4 items-center">
              <div className="flex flex-col gap-3 md:gap-8 h-[280px] md:h-[500px] justify-between text-black/30 mr-2 md:mr-4">
                  <button
                    onClick={() => setScrollIndex(prev => Math.max(0, prev - 1))}
                    className="hover:text-black transition-colors p-2"
                  >
                    <ChevronUp className="w-8 h-8 md:w-10 md:h-10" />
                  </button>
                  <button
                    onClick={() => setScrollIndex(prev => Math.min(yearDays.length - 1, prev + 1))}
                    className="hover:text-black transition-colors p-2"
                  >
                    <ChevronDown className="w-8 h-8 md:w-10 md:h-10" />
                  </button>
                </div>

                <div
                  ref={timelineRef}
                  className="relative h-[280px] md:h-[500px] w-28 md:w-32 overflow-hidden flex justify-center"
                >
                  <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white to-transparent z-10 pointer-events-none" />
                  <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white to-transparent z-10 pointer-events-none" />

                  <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-[100px] border-y border-black/10 pointer-events-none z-0" />

                  <motion.div
                    className="absolute w-full"
                    style={{ top: '50%', marginTop: -ITEM_HEIGHT / 2 }}
                  >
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
                            opacity: isActive ? 1 : Math.max(0.1, 1 - Math.abs(diff) * 0.3)
                          }}
                          className="absolute left-0 right-0 flex flex-col flex-1 items-center justify-center font-medium cursor-pointer"
                          style={{ height: ITEM_HEIGHT }}
                          onClick={() => setScrollIndex(day.index)}
                          aria-current={day.index === todayIndex ? "date" : undefined}
                          title={day.index === todayIndex ? t("events.today", { defaultValue: "Сегодня" }) : undefined}
                        >
                          <span className={`event-date-number text-5xl md:text-6xl leading-none -mb-3 ${isActive ? 'event-date-number--active' : ''}`}>
                            {day.date < 10 ? `0${day.date}` : day.date}
                          </span>
                          <span className="text-sm md:text-base uppercase text-gray-600">
                            {weekday(day.value)}
                          </span>
                        </motion.div>
                      );
                    })}
                  </motion.div>
                </div>
              </div>
            </div>

            {/* Event Cards */}
            <div className="flex-1 w-full relative">
              {selectionLabel ? (
                <div className="mb-5 flex flex-wrap items-center gap-3">
                  <span className="text-sm font-bold uppercase tracking-widest text-black/60">{selectionLabel}</span>
                  {year === 2024 ? (
                    <span className="rounded-full border border-black/10 px-3 py-1 text-xs font-semibold text-black/60">
                      {t("events.archive2024", { defaultValue: "Архив календаря 2024" })}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${year}-${currentMonth}-${scrollIndex}-${selection.mode}-${selectedCategories.join()}`}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.4 }}
                  className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6"
                >
                  {events.length > 0 ? events.map((event) => (
                    <Link
                      key={event.id}
                      to={href(`/event/${event.id}`)}
                      className="group relative aspect-[4/5] w-full overflow-hidden rounded-xl md:rounded-2xl transition-all duration-300 transform md:hover:-translate-y-2 block"
                    >
                      <img
                        src={event.image}
                        alt={event.title}
                        className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-transparent"></div>

                      <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap gap-2">
                        <span className="bg-white/20 backdrop-blur-md border border-white/30 text-white text-[10px] md:text-xs font-medium px-4 py-1.5 rounded-full uppercase tracking-wider">
                          {event.category}
                        </span>
                        {event.status === "archived" ? (
                          <span className="bg-black/40 backdrop-blur-md border border-white/20 text-white text-[10px] px-3 py-1.5 rounded-full uppercase tracking-wider">2024 · архив</span>
                        ) : null}
                      </div>

                      <div className="absolute bottom-0 left-0 p-4 md:p-6 w-full">
                        {event.dateLabel ? <div className="text-[11px] font-semibold text-white/75 mb-2">{event.dateLabel}</div> : null}
                        <h3 className="text-sm md:text-lg font-bold uppercase text-white tracking-wide leading-snug group-hover:text-white/75 transition-colors max-w-[95%]">
                          {event.title}
                        </h3>
                        {event.location ? <div className="mt-2 text-xs text-white/70 line-clamp-2">{event.location}</div> : null}
                      </div>
                    </Link>
                  )) : (
                    <div className="col-span-full py-12 text-center text-gray-500 font-medium">
                      <div>{t("events.empty")}</div>
                      {year !== 2024 && years.includes(2024) ? (
                        <div className="mt-4 flex flex-col items-center gap-4">
                          <div>{t("events.archiveHint", { defaultValue: "Исторический календарь из документа доступен за 2024 год." })}</div>
                          <button
                            type="button"
                            onClick={() => setYear(2024)}
                            className="rounded-full bg-black px-6 py-3 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-neutral-800"
                          >
                            {t("events.openArchive2024", { defaultValue: "Открыть календарь 2024" })}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
