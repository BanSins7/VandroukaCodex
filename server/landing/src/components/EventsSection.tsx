import { useState, useRef, useEffect } from "react";
import { ChevronUp, ChevronDown, ChevronDown as ChevronDropdown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "react-router-dom";
import { getPseudoRandomEvents } from "../data/eventsData";
import { useTranslation } from "react-i18next";
import { localizedEvent } from "../lib/localizedContent";
import { LOCALE_TAGS, normalizeLocale, useLocalizedPath } from "../lib/locale";
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

interface DayInfo {
  index: number;
  month: number;
  date: number;
  isWeekend: boolean;
}

const yearDays: DayInfo[] = [];
let dayOfWeek = 0; // Starts on Monday for mocking
let dayIndex = 0;
for (let m = 0; m < 12; m++) {
  for (let d = 1; d <= DAYS_IN_MONTH[m]; d++) {
    yearDays.push({
      index: dayIndex++,
      month: m,
      date: d,
      isWeekend: (dayOfWeek % 7) >= 5
    });
    dayOfWeek++;
  }
}

const ITEM_HEIGHT = 100; // Height of each date item

export default function EventsSection() {
  const { t, i18n } = useTranslation();
  const { href } = useLocalizedPath();
  const localeTag = LOCALE_TAGS[normalizeLocale(i18n.language)];
  const months = Array.from({ length: 12 }, (_, month) =>
    new Intl.DateTimeFormat(localeTag, { month: "long" }).format(new Date(2026, month, 1)),
  );
  const weekday = (index: number) =>
    new Intl.DateTimeFormat(localeTag, { weekday: "short" }).format(new Date(2026, 0, 5 + index));
  const containerRef = useRef<HTMLDivElement>(null);
  
  // State for scroll position
  const [scrollIndex, setScrollIndex] = useState(212); // Start around August
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  
  // The month currently visible centrally
  const currentMonth = yearDays[Math.min(scrollIndex, yearDays.length - 1)]?.month || 0;
  
  // Derived segment (0 = 1-10, 1 = 11-20, 2 = 21+)
  const currentDate = yearDays[scrollIndex]?.date || 1;
  const currentSegment = currentDate <= 10 ? 0 : currentDate <= 20 ? 1 : 2;

  const handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.deltaY > 0) {
      setScrollIndex(prev => Math.min(yearDays.length - 1, prev + 1));
    } else {
      setScrollIndex(prev => Math.max(0, prev - 1));
    }
  };

  const timelineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const scrollToMonth = (monthIndex: number) => {
    const firstDayIndex = yearDays.findIndex(d => d.month === monthIndex);
    if (firstDayIndex !== -1) {
      setScrollIndex(firstDayIndex);
    }
    setIsDropdownOpen(false);
  };

  // We display a window around the current index
  const visibleDays = yearDays.slice(Math.max(0, scrollIndex - 3), scrollIndex + 4);

  const events = getPseudoRandomEvents(currentMonth, scrollIndex, [], 3)
    .map((event) => localizedEvent(event, i18n.language));

  return (
    <section className="w-full bg-white py-16 md:py-32 px-4 md:px-6 text-black relative z-10">
      <div className="w-full mx-auto">
        {/* Header */}
        <div className="mb-12">
          <h2 className="text-[40px] md:text-[80px] font-black tracking-tight text-black uppercase">
            {t('events.title')}
          </h2>
        </div>

        <div className="flex flex-col lg:flex-row gap-6 lg:gap-16 items-start w-full">
          
          {/* Left Side: Timeline */}
          <div className="w-full lg:w-[300px] shrink-0 flex flex-col items-center lg:items-start relative">
            
            {/* Month Dropdown */}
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
              {/* Arrows */}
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

              {/* Timeline Container */}
              <div 
                ref={timelineRef}
                className="relative h-[280px] md:h-[500px] w-28 md:w-32 overflow-hidden flex justify-center"
              >
                {/* Visual fading gradient */}
                <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white to-transparent z-10 pointer-events-none" />
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white to-transparent z-10 pointer-events-none" />
                
                {/* Current date indicator line/box */}
                <div className="absolute top-1/2 -translate-y-1/2 left-0 right-0 h-[100px] border-y border-black/10 pointer-events-none z-0" />

                <motion.div 
                  className="absolute w-full"
                  style={{ top: '50%', marginTop: -ITEM_HEIGHT / 2 }}
                >
                  {/* We render exactly mapped indices */}
                  {yearDays.map((day) => {
                    const diff = day.index - scrollIndex;
                    if (Math.abs(diff) > 4) return null; // Only render nearby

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
                      >
                        <span className={`event-date-number text-5xl md:text-6xl leading-none -mb-3 ${isActive ? 'event-date-number--active' : ''}`}>
                          {day.date < 10 ? `0${day.date}` : day.date}
                        </span>
                        <span className="text-sm md:text-base uppercase text-gray-600">
                          {weekday(day.index)}
                        </span>
                      </motion.div>
                    );
                  })}
                </motion.div>
              </div>
            </div>

          </div>

          {/* Right Side: Event Cards */}
          <div className="flex-1 w-full relative flex flex-col">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${currentMonth}-${scrollIndex}`}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.4 }}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6"
              >
                {events.map((event) => (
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
                    
                    <div className="absolute top-4 left-4 z-10">
                      <span className="bg-white/20 backdrop-blur-md border border-white/30 text-white text-[10px] md:text-xs font-medium px-4 py-1.5 rounded-full uppercase tracking-wider">
                        {event.category}
                      </span>
                    </div>

                    <div className="absolute bottom-0 left-0 p-4 md:p-6 w-full">
                      <h3 className="text-xs sm:text-sm md:text-base font-bold uppercase text-white tracking-wide leading-snug group-hover:text-white/75 transition-colors max-w-[90%]">
                        {event.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </motion.div>
            </AnimatePresence>
            
            <div className="mt-12 flex justify-start lg:justify-end">
              <Link 
                to={href("/events")}
                className="inline-flex items-center gap-2 bg-black text-white hover:bg-neutral-800 font-bold px-8 py-4 rounded-full transition-colors uppercase tracking-widest text-sm"
              >
                {t('events.viewAll')}
              </Link>
            </div>
          </div>
          
        </div>
      </div>
    </section>
  );
}
