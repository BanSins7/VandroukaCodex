"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Calendar as CalendarIcon,
  MapPin,
  ExternalLink,
  Clock,
  ChevronLeft,
  ChevronRight,
  Tag,
  Loader2,
  AlertCircle,
  X,
  Heart,
  Share2,
  Search,
  Navigation,
  Plus,
} from "lucide-react";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  isToday,
  addMonths,
  subMonths,
  getDay,
} from "date-fns";
import { cn } from "../lib/utils";
import styles from "./CalendarScreen.module.scss";

// ── Types ───────────────────────────────────────────────────────────────────

interface ServerEvent {
  id: string;
  source: string;
  sourceUrl?: string;
  title: string;
  description?: string;
  shortDescription?: string;
  category: string;
  tags?: string[];
  imageUrl?: string;
  dateStart: string;
  dateEnd?: string;
  time?: string;
  locationName?: string;
  address?: string;
  city: string;
  lat?: number;
  lng?: number;
  price?: string;
  isFree?: boolean;
  externalUrl?: string;
  lastFetchedAt: string;
}

// ── Category color map ──────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string> = {
  concert: "#F59E0B",
  festival: "#8B5CF6",
  exhibition: "#3B82F6",
  excursion: "#10B981",
  kids: "#EC4899",
  sport: "#EF4444",
  gastronomic: "#F97316",
  educational: "#06B6D4",
  "historical-cultural": "#6366F1",
  ecological: "#22C55E",
  religious: "#A855F7",
  active: "#EAB308",
  event: "#6B7280",
};

const DEFAULT_COLORS = [
  "#F59E0B", "#8B5CF6", "#3B82F6", "#10B981",
  "#EC4899", "#EF4444", "#F97316", "#06B6D4",
];

function getCategoryColor(cat: string): string {
  return CATEGORY_COLORS[cat] || DEFAULT_COLORS[cat.length % DEFAULT_COLORS.length];
}

const ALL_CATEGORIES = [
  "active",
  "event",
  "religious",
  "educational",
  "historical-cultural",
  "ecological",
  "gastronomic",
  "concert",
  "exhibition",
  "festival",
  "excursion",
  "kids",
  "sport",
];

// ── API fetch hook ──────────────────────────────────────────────────────────

function useEvents(month: Date, category?: string, city?: string) {
  const { i18n } = useTranslation();
  const [events, setEvents] = useState<ServerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const [cached, setCached] = useState(false);
  const cancelledRef = useRef(false);

  const loadEvents = useCallback(async () => {
    cancelledRef.current = false;
    setLoading(true);
    setError(null);
    try {
      const y = month.getFullYear();
      const m = String(month.getMonth() + 1).padStart(2, "0");
      const monthStr = `${y}-${m}`;
      const params = new URLSearchParams({ month: monthStr });
      if (category) params.set("category", category);
      if (city) params.set("city", city);
      if (i18n.language) params.set("lang", i18n.language);

      const res = await window.fetch(`/api/events?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (!cancelledRef.current) {
        setEvents(data.events || []);
        setSource(data.source || "");
        setCached(!!data.cached);
        setError(null);
      }
    } catch (err) {
      if (!cancelledRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load events");
        setEvents([]);
      }
    } finally {
      if (!cancelledRef.current) setLoading(false);
    }
  }, [month, category, city, i18n.language]);

  useEffect(() => {
    loadEvents();
    return () => { cancelledRef.current = true; };
  }, [loadEvents]);

  return { events, loading, error, source, cached };
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function getMonthNames(t: (k: string) => string): string[] {
  return [
    t("calendar.month.january"),
    t("calendar.month.february"),
    t("calendar.month.march"),
    t("calendar.month.april"),
    t("calendar.month.may"),
    t("calendar.month.june"),
    t("calendar.month.july"),
    t("calendar.month.august"),
    t("calendar.month.september"),
    t("calendar.month.october"),
    t("calendar.month.november"),
    t("calendar.month.december"),
  ];
}

function getWeekdayShortNames(t: (k: string) => string): string[] {
  return [
    t("calendar.weekday.sun"),
    t("calendar.weekday.mon"),
    t("calendar.weekday.tue"),
    t("calendar.weekday.wed"),
    t("calendar.weekday.thu"),
    t("calendar.weekday.fri"),
    t("calendar.weekday.sat"),
  ];
}

// ── Event detail modal ──────────────────────────────────────────────────────

function EventModal({ event, onClose }: { event: ServerEvent; onClose: () => void }) {
  const { t } = useTranslation();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <button className={styles.modalClose} onClick={onClose} aria-label={t("common.close")}>
          <X size={22} />
        </button>

        {event.imageUrl && (
          <div className={styles.modalImage}>
            <img src={event.imageUrl} alt={event.title} loading="lazy" />
            <div className={styles.modalImageOverlay} />
            <span
              className={styles.modalCategoryBadge}
              style={{ background: getCategoryColor(event.category) }}
            >
              <Tag size={12} />
              {t(`calendar.category.${event.category}`) || event.category}
            </span>
          </div>
        )}

        <div className={styles.modalBody}>
          <h2 className={styles.modalTitle}>{event.title}</h2>

          <div className={styles.modalMeta}>
            <span className={styles.modalDate}>
              <CalendarIcon size={14} />
              {event.dateStart}
              {event.dateEnd && event.dateEnd !== event.dateStart && ` – ${event.dateEnd}`}
            </span>
            {event.time && (
              <span className={styles.modalTime}>
                <Clock size={14} />
                {event.time}
              </span>
            )}
          </div>

          {event.locationName && (
            <div className={styles.modalLocation}>
              <MapPin size={14} />
              <span>{event.locationName}</span>
              {event.address && <span className={styles.modalAddress}>, {event.address}</span>}
            </div>
          )}

          {event.price && (
            <div className={styles.modalPrice}>
              <span className={cn(styles.priceTag, event.isFree && styles.priceFree)}>
                {event.isFree ? t("estimates.free") : event.price}
              </span>
            </div>
          )}

          {event.shortDescription && (
            <p className={styles.modalDesc}>{event.shortDescription}</p>
          )}
          {event.description && (
            <p className={styles.modalDescFull}>{event.description}</p>
          )}

          <div className={styles.modalActions}>
            {event.externalUrl && (
              <a
                href={event.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.modalBtnPrimary}
              >
                <ExternalLink size={16} />
                {t("calendar.openOfficialPage")}
              </a>
            )}
            {event.lat && event.lng && (
              <a
                href={`https://www.openstreetmap.org/?mlat=${event.lat}&mlon=${event.lng}&zoom=16`}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.modalBtnSecondary}
              >
                <Navigation size={16} />
                {t("calendar.showOnMap")}
              </a>
            )}
            <button className={styles.modalBtnSecondary}>
              <Plus size={16} />
              {t("calendar.addToTrip")}
            </button>
          </div>

          <div className={styles.modalSource}>
            <span className={styles.sourceLabel}>{t("calendar.source")}</span>
            <span className={styles.sourceValue}>{event.source}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Empty state component ───────────────────────────────────────────────────

function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: React.ElementType;
  title: string;
  hint: string;
}) {
  return (
    <div className={styles.emptyState}>
      <Icon size={56} strokeWidth={1.2} />
      <h3>{title}</h3>
      <p>{hint}</p>
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────

export function CalendarScreen() {
  const { t } = useTranslation();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<ServerEvent | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  const { events, loading, error, source, cached } = useEvents(
    currentMonth,
    selectedCategory || undefined,
    "Minsk"
  );

  const monthNames = useMemo(() => getMonthNames(t), [t]);
  const weekdayNames = useMemo(() => getWeekdayShortNames(t), [t]);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // Map events by date
  const eventsByDate = useMemo(() => {
    const map = new Map<string, ServerEvent[]>();
    events.forEach((e) => {
      if (!map.has(e.dateStart)) map.set(e.dateStart, []);
      map.get(e.dateStart)!.push(e);
    });
    return map;
  }, [events]);

  // Selected date events
  const selectedDateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const dayEvents = eventsByDate.get(selectedDateStr) || [];

  // Filter events by search
  const filteredEvents = useMemo(() => {
    let result = events;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          (e.shortDescription || "").toLowerCase().includes(q) ||
          (e.locationName || "").toLowerCase().includes(q)
      );
    }
    return result;
  }, [events, searchQuery]);

  const shownEvents = selectedDate && dayEvents.length > 0 && !searchQuery
    ? dayEvents
    : filteredEvents;

  const handlePrevMonth = () => setCurrentMonth((m) => subMonths(m, 1));
  const handleNextMonth = () => setCurrentMonth((m) => addMonths(m, 1));

  return (
    <div className={styles.container}>
      {/* ── Header ── */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <h1 className={styles.title}>{t("calendar.allEvents")}</h1>
          <p className={styles.subtitle}>{t("calendar.eventsInCity", { city: "Minsk" })}</p>
        </div>
        <div className={styles.headerRight}>
          <button
            className={styles.searchToggle}
            onClick={() => setShowSearch(!showSearch)}
            aria-label={t("common.search")}
          >
            <Search size={20} />
          </button>
        </div>
      </div>

      {/* ── Search ── */}
      {showSearch && (
        <div className={styles.searchBar}>
          <Search size={18} className={styles.searchIcon} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("calendar.searchPlaceholder")}
            className={styles.searchInput}
            autoFocus
          />
          {searchQuery && (
            <button className={styles.searchClear} onClick={() => setSearchQuery("")}>
              <X size={16} />
            </button>
          )}
        </div>
      )}

      {/* ── Category chips ── */}
      <div className={styles.categoryScroll}>
        <button
          className={cn(styles.categoryChip, !selectedCategory && styles.categoryActive)}
          onClick={() => setSelectedCategory(null)}
        >
          {t("calendar.allCategories")}
        </button>
        {ALL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            className={cn(
              styles.categoryChip,
              selectedCategory === cat && styles.categoryActive,
            )}
            style={selectedCategory === cat ? { borderColor: getCategoryColor(cat) } : undefined}
            onClick={() => setSelectedCategory(selectedCategory === cat ? null : cat)}
          >
            <Tag size={12} />
            {t(`calendar.category.${cat}`)}
          </button>
        ))}
      </div>

      {/* ── Main layout ── */}
      <div className={styles.mainLayout}>
        {/* ── Date rail (left side) ── */}
        <aside className={styles.dateRail}>
          <div className={styles.monthSelector}>
            <button className={styles.monthNavBtn} onClick={handlePrevMonth} aria-label={t("calendar.prevMonth")}>
              <ChevronLeft size={18} />
            </button>
            <select
              className={styles.monthSelect}
              value={currentMonth.getMonth()}
              onChange={(e) => setCurrentMonth(new Date(currentMonth.getFullYear(), Number(e.target.value), 1))}
            >
              {monthNames.map((name, i) => (
                <option key={i} value={i}>{name}</option>
              ))}
            </select>
            <select
              className={styles.monthSelect}
              value={currentMonth.getFullYear()}
              onChange={(e) => setCurrentMonth(new Date(Number(e.target.value), currentMonth.getMonth(), 1))}
            >
              {Array.from({ length: 10 }, (_, i) => {
                const y = new Date().getFullYear() - 2 + i;
                return <option key={y} value={y}>{y}</option>;
              })}
            </select>
            <button className={styles.monthNavBtn} onClick={handleNextMonth} aria-label={t("calendar.nextMonth")}>
              <ChevronRight size={18} />
            </button>
          </div>

          <div className={styles.railDays}>
            {daysInMonth.map((day) => {
              const dateStr = format(day, "yyyy-MM-dd");
              const dayEvts = eventsByDate.get(dateStr) || [];
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const isDayToday = isToday(day);

              return (
                <button
                  key={dateStr}
                  className={cn(
                    styles.railDay,
                    isDayToday && styles.railDayToday,
                    isSelected && styles.railDaySelected,
                    dayEvts.length > 0 && styles.railDayHasEvents,
                  )}
                  onClick={() => setSelectedDate(day)}
                >
                  <span className={styles.railDayNum}>{format(day, "d")}</span>
                  <span className={styles.railDayName}>{weekdayNames[getDay(day)]}</span>
                  {dayEvts.length > 0 && (
                    <span className={styles.railDayDots}>
                      {dayEvts.slice(0, 3).map((_, i) => (
                        <span key={i} className={styles.railDayDot} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* ── Event panel (right side) ── */}
        <section className={styles.eventPanel}>
          {loading ? (
            <div className={styles.loadingCenter}>
              <Loader2 size={32} className={styles.spin} />
              <span>{t("calendar.loading")}</span>
            </div>
          ) : error ? (
            <EmptyState
              icon={AlertCircle}
              title={t("calendar.loadError")}
              hint={t("calendar.unavailableHint")}
            />
          ) : shownEvents.length === 0 ? (
            <EmptyState
              icon={CalendarIcon}
              title={searchQuery ? t("calendar.noEventsTitle") : t("calendar.noEventsMonthTitle")}
              hint={searchQuery ? t("calendar.noEventsHint") : t("calendar.noEventsMonthHint")}
            />
          ) : (
            <>
              <div className={styles.eventPanelHeader}>
                <div>
                  <h2 className={styles.eventPanelDate}>
                    {selectedDate ? format(selectedDate, "d") : format(currentMonth, "MMMM")}
                  </h2>
                  <p className={styles.eventPanelDateLabel}>
                    {selectedDate
                      ? format(selectedDate, "EEEE, MMMM yyyy")
                      : format(currentMonth, "MMMM yyyy")}
                  </p>
                </div>
                <div className={styles.eventPanelCount}>
                  {t("calendar.eventsCount", { count: shownEvents.length })}
                </div>
              </div>

              <div className={styles.eventCards}>
                {shownEvents.map((event) => (
                  <button
                    key={event.id}
                    className={styles.eventCard}
                    onClick={() => setSelectedEvent(event)}
                  >
                    <div className={styles.eventCardImage}>
                      {event.imageUrl ? (
                        <img src={event.imageUrl} alt={event.title} loading="lazy" />
                      ) : (
                        <div className={styles.eventCardImageFallback}>
                          <CalendarIcon size={32} />
                        </div>
                      )}
                      <div className={styles.eventCardImageOverlay} />
                      <span
                        className={styles.eventCardCat}
                        style={{ background: getCategoryColor(event.category) }}
                      >
                        {t(`calendar.category.${event.category}`) || event.category}
                      </span>
                      <h3 className={styles.eventCardTitleOverlay}>{event.title}</h3>
                    </div>
                    <div className={styles.eventCardContent}>
                      <div className={styles.eventCardMeta}>
                        <span className={styles.eventCardDate}>
                          <CalendarIcon size={13} />
                          {event.dateStart}
                        </span>
                        {event.time && (
                          <span className={styles.eventCardTime}>
                            <Clock size={13} /> {event.time}
                          </span>
                        )}
                        {event.locationName && (
                          <span className={styles.eventCardLoc}>
                            <MapPin size={13} /> {event.locationName}
                          </span>
                        )}
                      </div>
                      <div className={styles.eventCardFooter}>
                        {event.price ? (
                          <span className={cn(styles.eventCardPrice, event.isFree && styles.priceFree)}>
                            {event.isFree ? t("estimates.free") : event.price}
                          </span>
                        ) : (
                          <span />
                        )}
                        <span className={styles.eventCardSource}>{event.source}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {cached && !loading && (
            <p className={styles.cacheNotice}>{t("calendar.cacheNotice")}</p>
          )}
        </section>
      </div>

      {/* ── Event detail modal ── */}
      {selectedEvent && (
        <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
      )}

      {/* ── Footer ── */}
      <div className={styles.footer}>
        <p>
          {t("calendar.dataFrom")}{" "}
          <a href="https://minsktourism.by/" target="_blank" rel="noopener noreferrer">minsktourism.by</a>
          {source && <span className={styles.footerSources}> · {source}</span>}
        </p>
      </div>
    </div>
  );
}
