"use client";

import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  Calendar as CalendarIcon, MapPin, ExternalLink, Clock,
  ChevronLeft, ChevronRight, Tag, Loader2, AlertCircle,
} from "lucide-react";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, isToday, addMonths, subMonths } from "date-fns";
import { ru } from "date-fns/locale";
import { cn } from "../lib/utils";
import styles from "./CalendarScreen.module.scss";

// ── Event types ─────────────────────────────────────────────────────────────

interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
  description?: string;
  location: string;
  category: string;
  price?: string;
  image?: string;
  url: string;
  source: string;
}

// ── Category colours ────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string> = {
  "Концерты": "#F59E0B",
  "Фестивали": "#8B5CF6",
  "Выставки": "#3B82F6",
  "Театр": "#EC4899",
  "Экскурсии": "#10B981",
  "Мастер-классы": "#F97316",
  "События": "#6B7280",
  Concerts: "#F59E0B",
  Festivals: "#8B5CF6",
  Exhibitions: "#3B82F6",
  Theatre: "#EC4899",
  Excursions: "#10B981",
  "Master classes": "#F97316",
  Events: "#6B7280",
};

// ── Main Component ─────────────────────────────────────────────────────────

export function CalendarScreen() {
  const { t, i18n } = useTranslation();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [source, setSource] = useState<string>("");

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const month = currentMonth.getMonth() + 1;
      const year = currentMonth.getFullYear();
      const res = await fetch(`/api/calendar/events?month=${month}&year=${year}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setEvents(data.events || []);
      setSource(data.source || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events");
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [currentMonth]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const categories = [...new Set(events.map((e) => e.category))];

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Pad with days from previous/next month
  const startPad = monthStart.getDay() === 0 ? 6 : monthStart.getDay() - 1; // Monday start
  const endPad = 7 - ((startPad + daysInMonth.length) % 7 || 7);

  const padStart = Array.from({ length: startPad }, (_, i) => {
    const d = new Date(monthStart);
    d.setDate(d.getDate() - (startPad - i));
    return d;
  });

  const padEnd = Array.from({ length: endPad }, (_, i) => {
    const d = new Date(monthEnd);
    d.setDate(d.getDate() + i + 1);
    return d;
  });

  const allDays = [...padStart, ...daysInMonth, ...padEnd];

  const selectedDateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const dayEvents = events.filter((e) => e.date === selectedDateStr);
  const filteredEvents = selectedCategory
    ? dayEvents.filter((e) => e.category === selectedCategory)
    : dayEvents;

  const monthEventsMap = new Map<string, CalendarEvent[]>();
  events.forEach((e) => {
    if (!monthEventsMap.has(e.date)) monthEventsMap.set(e.date, []);
    monthEventsMap.get(e.date)!.push(e);
  });

  const handlePrevMonth = () => setCurrentMonth((m) => subMonths(m, 1));
  const handleNextMonth = () => setCurrentMonth((m) => addMonths(m, 1));

  // Use locale-aware day names, fallback to Russian
  const weekDays =
    i18n.language === "en"
      ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
      : ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

  const dateLocale = i18n.language === "en" ? undefined : ru;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{t("calendar.title", "Календарь событий")}</h1>
          <p className={styles.subtitle}>{t("calendar.subtitle", "Мероприятия Минска: концерты, выставки, фестивали и экскурсии")}</p>
        </div>
      </div>

      {/* ── Month Navigation ── */}
      <div className={styles.monthNav}>
        <button className={styles.monthNavBtn} onClick={handlePrevMonth} aria-label={t("calendar.prevMonth", "Предыдущий месяц")}>
          <ChevronLeft size={18} />
        </button>
        <h2 className={styles.monthTitle}>
          {format(currentMonth, "LLLL yyyy", { locale: dateLocale })}
        </h2>
        <button className={styles.monthNavBtn} onClick={handleNextMonth} aria-label={t("calendar.nextMonth", "Следующий месяц")}>
          <ChevronRight size={18} />
        </button>
      </div>

      <div className={styles.calendarGrid}>
        {/* ── Calendar ── */}
        <div className={styles.calendar}>
          <div className={styles.weekDays}>
            {weekDays.map((d) => (
              <span key={d} className={styles.weekDay}>{d}</span>
            ))}
          </div>
          <div className={styles.days}>
            {allDays.map((day, idx) => {
              const dateStr = format(day, "yyyy-MM-dd");
              const dayEvts = monthEventsMap.get(dateStr) || [];
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const isCurrentMonthDay = isSameMonth(day, currentMonth);

              return (
                <button
                  key={idx}
                  className={cn(
                    styles.day,
                    !isCurrentMonthDay && styles.dayOther,
                    isToday(day) && styles.dayToday,
                    isSelected && styles.daySelected,
                    dayEvts.length > 0 && styles.dayHasEvents,
                  )}
                  onClick={() => setSelectedDate(day)}
                  aria-label={format(day, "d MMMM yyyy", { locale: dateLocale })}
                >
                  <span>{format(day, "d")}</span>
                  {dayEvts.length > 0 && (
                    <span className={styles.dayDot} />
                  )}
                </button>
              );
            })}
          </div>

          {loading && (
            <div className={styles.loading}>
              <Loader2 size={20} className={styles.spin} />
              {t("calendar.loading", "Загрузка событий…")}
            </div>
          )}

          {error && !loading && (
            <div className={styles.error}>
              <AlertCircle size={18} />
              {t("calendar.loadError", "Не удалось загрузить события")}
            </div>
          )}
        </div>

        {/* ── Events for selected day ── */}
        <div className={styles.eventsPanel}>
          {selectedDate ? (
            <>
              <h3 className={styles.eventsDate}>
                {format(selectedDate, "d MMMM yyyy", { locale: dateLocale })}
              </h3>

              {/* Category filters */}
              {categories.length > 0 && (
                <div className={styles.categoryFilters}>
                  <button
                    className={cn(styles.categoryChip, !selectedCategory && styles.categoryActive)}
                    onClick={() => setSelectedCategory(null)}
                  >
                    {t("calendar.allCategories", "Все")}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      className={cn(
                        styles.categoryChip,
                        selectedCategory === cat && styles.categoryActive,
                      )}
                      style={selectedCategory === cat ? { borderColor: CATEGORY_COLORS[cat] || "#6B7280" } : undefined}
                      onClick={() => setSelectedCategory(selectedCategory === cat ? null : cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              {loading ? (
                <div className={styles.loading}>
                  <Loader2 size={24} className={styles.spin} />
                </div>
              ) : filteredEvents.length === 0 ? (
                <div className={styles.noEvents}>
                  <CalendarIcon size={28} />
                  <p>{t("calendar.noEvents", "В этот день событий нет")}</p>
                </div>
              ) : (
                <div className={styles.eventsList}>
                  {filteredEvents.map((event) => (
                    <div key={event.id} className={styles.eventCard}>
                      <div className={styles.eventMeta}>
                        <span
                          className={styles.eventCategory}
                          style={{ background: CATEGORY_COLORS[event.category] || "#6B7280" }}
                        >
                          <Tag size={11} />
                          {event.category}
                        </span>
                        {event.price && (
                          <span className={styles.eventPrice}>{event.price}</span>
                        )}
                      </div>
                      <h4 className={styles.eventTitle}>{event.title}</h4>
                      <div className={styles.eventDetails}>
                        {event.time && (
                          <span><Clock size={13} /> {event.time}</span>
                        )}
                        <span><MapPin size={13} /> {event.location}</span>
                      </div>
                      <a
                        href={event.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.eventLink}
                      >
                        <ExternalLink size={13} />
                        {t("calendar.moreLink", "Подробнее на сайте")}
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className={styles.noSelection}>
              <CalendarIcon size={36} />
              <h3>{t("calendar.selectDate", "Выберите дату")}</h3>
              <p>{t("calendar.selectDateHint", "Нажмите на число в календаре, чтобы увидеть события этого дня")}</p>
            </div>
          )}
        </div>
      </div>

      <div className={styles.footer}>
        <p>
          {t("calendar.dataFrom", "Данные предоставлены")}{" "}
          <a href="https://minsktourism.by/" target="_blank" rel="noopener noreferrer">minsktourism.by</a>.
          {" "}{t("calendar.viewAll", "Для полной афиши посетите сайт")}.
        </p>
      </div>
    </div>
  );
}
