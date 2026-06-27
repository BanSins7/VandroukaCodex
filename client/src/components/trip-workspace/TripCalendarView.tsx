"use client";

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDndContext,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { addWeeks, format, parseISO } from "date-fns";
import { be, enUS, ru, zhCN } from "date-fns/locale";
import { motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import {
  BedDouble,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plane,
  Plus,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal, SafeImage } from "@/components/ui";
import {
  MOCK_CALENDAR_DAYS,
  MOCK_CALENDAR_WEEK_START,
  type CalendarDay,
  type CalendarEvent,
} from "@/mocks/tripCalendarMock";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { normalizeAppLocale } from "@/lib/dateUtils";
import { showToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useTripCalendar } from "@/hooks/useTripWorkspaceSections";
import { TripCalendarSkeleton } from "@/components/trip-workspace/TripPageSkeletons";
import styles from "./TripCalendarView.module.scss";

interface TripCalendarViewProps {
  tripId: string;
}

const DATE_LOCALES = { ru, en: enUS, be, zh: zhCN } as const;

/** Prefer the column under the cursor — closestCorners misses empty days beside tall cards. */
const calendarCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;
  return rectIntersection(args);
};

function shiftMockDays(days: CalendarDay[], weekOffset: number): CalendarDay[] {
  if (weekOffset === 0) return days.map((day) => ({ ...day, events: day.events.map((e) => ({ ...e })) }));
  return days.map((day, index) => {
    const date = format(addWeeks(parseISO(day.date), weekOffset), "yyyy-MM-dd");
    return {
      ...day,
      date,
      isHighlighted: weekOffset === 0 ? day.isHighlighted : index === 1,
      alesyaHint: weekOffset === 0 ? day.alesyaHint : undefined,
      events: day.events.map((event) => ({ ...event, date })),
    };
  });
}

function buildEmptyWeek(startDate: string, weekOffset: number): CalendarDay[] {
  const start = addWeeks(parseISO(startDate), weekOffset);
  return Array.from({ length: 7 }, (_, index) => ({
    date: format(addWeeks(start, 0 + Math.floor(index / 7)), "yyyy-MM-dd"),
    emptyState: "add" as const,
    events: [],
  })).map((day, index) => ({
    ...day,
    date: format(new Date(start.getFullYear(), start.getMonth(), start.getDate() + index), "yyyy-MM-dd"),
  }));
}

function mapApiDay(raw: unknown): CalendarDay {
  const day = raw as {
    date: string;
    isHighlighted?: boolean;
    is_highlighted?: boolean;
    emptyState?: "noPlans" | "add";
    empty_state?: "noPlans" | "add";
    alesyaHint?: CalendarDay["alesyaHint"];
    alesya_hint?: CalendarDay["alesyaHint"];
    events?: Array<{
      id: string;
      type: CalendarEvent["type"];
      date?: string;
      tagKey?: string;
      tag_key?: string | null;
      tagFallback?: string;
      tag?: string | null;
      titleKey?: string;
      title_key?: string | null;
      titleFallback?: string;
      title?: string;
      lines?: CalendarEvent["lines"];
      image?: string;
    }>;
  };
  return {
    date: day.date,
    isHighlighted: day.isHighlighted ?? day.is_highlighted,
    emptyState: day.emptyState ?? day.empty_state ?? (day.events?.length ? undefined : "add"),
    alesyaHint: day.alesyaHint ?? day.alesya_hint,
    events: (day.events ?? []).map((event) => ({
      id: event.id,
      type: event.type,
      date: event.date ?? day.date,
      tagKey: event.tagKey ?? event.tag_key ?? `tripWorkspace.calendar.tags.${event.type}`,
      tagFallback: event.tagFallback ?? event.tag ?? event.type,
      titleKey: event.titleKey ?? event.title_key ?? event.title ?? event.id,
      titleFallback: event.titleFallback ?? event.title ?? event.id,
      lines: event.lines ?? [],
      image: event.image,
    })),
  };
}

function findEventDay(days: CalendarDay[], eventId: string): string | null {
  for (const day of days) {
    if (day.events.some((e) => e.id === eventId)) return day.date;
  }
  return null;
}

function moveEventBetweenDays(
  days: CalendarDay[],
  eventId: string,
  sourceDate: string,
  destDate: string
): CalendarDay[] {
  if (sourceDate === destDate) return days;

  const event = days.find((d) => d.date === sourceDate)?.events.find((e) => e.id === eventId);
  if (!event) return days;

  return days.map((day) => {
    if (day.date === sourceDate) {
      const nextEvents = day.events.filter((e) => e.id !== eventId);
      return {
        ...day,
        events: nextEvents,
        emptyState: nextEvents.length === 0 ? day.emptyState ?? "add" : undefined,
      };
    }
    if (day.date === destDate) {
      return {
        ...day,
        events: [...day.events, { ...event, date: destDate }],
        emptyState: undefined,
      };
    }
    return day;
  });
}

function EventCardContent({ event }: { event: CalendarEvent }) {
  const { t } = useTranslation();
  const TypeIcon = event.type === "flight" ? Plane : event.type === "hotel" ? BedDouble : null;

  return (
    <>
      {event.image && (
        <div className={styles.eventImageWrap}>
          <SafeImage
            src={event.image}
            alt={t(event.titleKey, event.titleFallback)}
            fill
            className={styles.eventImage}
          />
        </div>
      )}

      <div className={styles.eventBody}>
        <div className={styles.eventTagRow}>
          <span className={styles.eventTag}>{t(event.tagKey, event.tagFallback)}</span>
          {TypeIcon && <TypeIcon size={14} aria-hidden className={styles.eventTypeIcon} />}
        </div>
        <h3 className={styles.eventTitle}>{t(event.titleKey, event.titleFallback)}</h3>
        {event.lines.map((line) => (
          <p key={line.key} className={styles.eventLine}>
            {t(line.key, line.fallback)}
          </p>
        ))}
      </div>
    </>
  );
}

function SortableEventCard({
  event,
  onOpen,
  isDragOverlay,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
  isDragOverlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: event.id,
  });
  const didDragRef = useRef(false);

  useEffect(() => {
    if (isDragging) didDragRef.current = true;
  }, [isDragging]);

  const style = {
    transform: transform ? CSS.Transform.toString(transform) : undefined,
    transition: isDragging ? transition : undefined,
  };

  const handleClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    onOpen(event);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={styles.eventCardWrap}
      {...attributes}
      {...listeners}
    >
      <article
        className={cn(
          styles.eventCard,
          styles[`event${event.type.charAt(0).toUpperCase()}${event.type.slice(1)}`],
          isDragging && styles.eventCardDragging,
          isDragOverlay && styles.eventCardOverlay
        )}
        onClick={handleClick}
      >
        <span className={styles.eventDragHandle} aria-hidden>
          <GripVertical size={12} />
        </span>
        <EventCardContent event={event} />
      </article>
    </div>
  );
}

function DayDropZone({
  day,
  selectedDate,
  dateLocale,
  isDragging,
  onSelectDay,
  onAdd,
  onOpenEvent,
  onAlesya,
}: {
  day: CalendarDay;
  selectedDate: string | null;
  dateLocale: typeof ru;
  isDragging: boolean;
  onSelectDay: (date: string) => void;
  onAdd: (date: string) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onAlesya: () => void;
}) {
  const { t } = useTranslation();
  const { over } = useDndContext();
  const { setNodeRef, isOver } = useDroppable({ id: day.date });
  const date = parseISO(day.date);
  const dayLabel = format(date, "EEE", { locale: dateLocale }).toUpperCase();
  const dayNumber = format(date, "d");
  const isSelected = selectedDate === day.date;
  const isDropTarget =
    isOver ||
    over?.id === day.date ||
    (over?.id != null && day.events.some((event) => event.id === over.id));

  return (
    <section
      className={cn(
        styles.dayColumn,
        day.isHighlighted && styles.dayColumnHighlighted,
        isSelected && styles.dayColumnSelected,
        isDropTarget && styles.dayColumnDropTarget
      )}
    >
      <button
        type="button"
        className={styles.dayHeader}
        onClick={() => onSelectDay(day.date)}
        aria-pressed={isSelected}
      >
        <span className={styles.dayName}>{dayLabel}</span>
        <span className={styles.dayNumber}>{dayNumber}</span>
      </button>

      <div className={styles.dayBody}>
        <div ref={setNodeRef} className={styles.dayDropArea}>
          <SortableContext
            id={day.date}
            items={day.events.map((e) => e.id)}
            strategy={verticalListSortingStrategy}
          >
            {day.events.length > 0 ? (
              <div className={styles.eventList}>
                {day.events.map((event) => (
                  <SortableEventCard key={event.id} event={event} onOpen={onOpenEvent} />
                ))}
              </div>
            ) : (
              <div
                className={cn(
                  styles.dropPlaceholder,
                  isDragging && styles.dropPlaceholderActive,
                  day.emptyState === "noPlans" && styles.dropPlaceholderMuted
                )}
                role="button"
                tabIndex={0}
                onClick={() => !isDragging && onAdd(day.date)}
                onKeyDown={(e) => {
                  if (!isDragging && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onAdd(day.date);
                  }
                }}
              >
                {isDragging ? (
                  <span className={styles.dropHint}>
                    {t("tripWorkspace.calendar.dropHere", "Отпустите здесь")}
                  </span>
                ) : day.emptyState === "noPlans" ? (
                  <>
                    <span>{t("tripWorkspace.calendar.noPlans", "Нет планов")}</span>
                    <span className={styles.emptyStateHint}>
                      {t("tripWorkspace.calendar.tapToAdd", "Нажмите, чтобы добавить")}
                    </span>
                  </>
                ) : (
                  <>
                    <Plus size={18} aria-hidden />
                    <span className={styles.addSlotLabel}>
                      {t("tripWorkspace.calendar.addEvent", "Добавить")}
                    </span>
                  </>
                )}
              </div>
            )}
          </SortableContext>
        </div>

        {day.alesyaHint && (
          <button type="button" className={styles.alesyaPill} onClick={onAlesya}>
            <UtensilsCrossed size={14} aria-hidden />
            {t(day.alesyaHint.key, day.alesyaHint.fallback)}
          </button>
        )}
      </div>
    </section>
  );
}

export function TripCalendarView({ tripId }: TripCalendarViewProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const dateLocale = DATE_LOCALES[normalizeAppLocale(i18n.language)];
  const { isGuest } = useAuthStore();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  const [weekOffset, setWeekOffset] = useState(0);
  const baseWeekStart = trip?.startDate ?? MOCK_CALENDAR_WEEK_START;
  const weekStart = useMemo(() => addWeeks(parseISO(baseWeekStart), weekOffset), [baseWeekStart, weekOffset]);
  const weekEnd = useMemo(
    () => format(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6), "yyyy-MM-dd"),
    [weekStart]
  );
  const { data: apiCalendar, isLoading, hasLoaded } = useTripCalendar(
    tripId,
    format(weekStart, "yyyy-MM-dd"),
    weekEnd
  );
  const [days, setDays] = useState<CalendarDay[]>(() =>
    isGuest ? [...MOCK_CALENDAR_DAYS] : buildEmptyWeek(baseWeekStart, 0)
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [direction, setDirection] = useState(0);

  useEffect(() => {
    if (isGuest) {
      setDays(shiftMockDays(MOCK_CALENDAR_DAYS, weekOffset));
      setSelectedDate(null);
      return;
    }
    if (!apiCalendar) {
      setDays(buildEmptyWeek(baseWeekStart, weekOffset));
      setSelectedDate(null);
      return;
    }
    const apiDays = (apiCalendar.days ?? []).map(mapApiDay);
    const byDate = new Map(apiDays.map((day) => [day.date, day]));
    setDays(
      buildEmptyWeek(baseWeekStart, weekOffset).map((day) => byDate.get(day.date) ?? day)
    );
    setSelectedDate(null);
  }, [apiCalendar, baseWeekStart, isGuest, weekOffset]);

  const monthLabel = format(weekStart, "LLLL yyyy", { locale: dateLocale });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } })
  );

  const href = useCallback(
    (section: string) => withLocale(`/dashboard/trip/${tripId}/${section}`, locale),
    [locale, tripId]
  );

  const handleToday = () => {
    setDirection(0);
    setWeekOffset(0);
  };

  const handlePrev = () => {
    setDirection(-1);
    setWeekOffset((v) => v - 1);
  };

  const handleNext = () => {
    setDirection(1);
    setWeekOffset((v) => v + 1);
  };

  const handleAdd = (date: string) => {
    setSelectedDate(date);
    showToast.info(
      t("tripWorkspace.calendar.addForDay", {
        defaultValue: "Добавление события на {{date}} — скоро",
        date: format(parseISO(date), "d MMMM", { locale: dateLocale }),
      })
    );
  };

  const handleAlesya = () => {
    showToast.info(t("tripWorkspace.calendar.dinnerSearching", "Алеся подбирает рестораны…"));
  };

  const handleOpenEvent = (event: CalendarEvent) => {
    setSelectedEvent(event);
  };

  const handleEventAction = () => {
    if (!selectedEvent) return;
    if (selectedEvent.type === "flight") {
      router.push(href("booking"));
      setSelectedEvent(null);
      return;
    }
    if (selectedEvent.type === "activity") {
      router.push(href("route"));
      setSelectedEvent(null);
      return;
    }
    showToast.info(t("tripWorkspace.calendar.hotelDetailsSoon", "Детали отеля — скоро"));
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    setActiveId(String(active.id));
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const overId = String(over.id);
    const activeEventId = String(active.id);

    setDays((prev) => {
      const dayDates = prev.map((d) => d.date);
      const sourceDate = findEventDay(prev, activeEventId);
      const destDate = dayDates.includes(overId) ? overId : findEventDay(prev, overId);
      if (!sourceDate || !destDate || sourceDate === destDate) return prev;
      return moveEventBetweenDays(prev, activeEventId, sourceDate, destDate);
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const activeEventId = String(active.id);
    setActiveId(null);
    if (!over) return;

    const overId = String(over.id);

    setDays((prev) => {
      const containerDate = findEventDay(prev, activeEventId);
      if (!containerDate) return prev;

      const day = prev.find((d) => d.date === containerDate);
      if (!day) return prev;

      const dayDates = prev.map((d) => d.date);
      const ids = day.events.map((e) => e.id);
      const oldIndex = ids.indexOf(activeEventId);
      const newIndex = ids.indexOf(overId);

      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        showToast.success(t("tripWorkspace.calendar.eventMoved", "Событие перенесено"));
        return prev.map((d) =>
          d.date === containerDate
            ? { ...d, events: arrayMove(d.events, oldIndex, newIndex) }
            : d
        );
      }

      if (dayDates.includes(overId)) {
        const sourceDate = findEventDay(prev, activeEventId);
        if (sourceDate && sourceDate !== overId) {
          showToast.success(t("tripWorkspace.calendar.eventMoved", "Событие перенесено"));
        }
      }

      return prev;
    });
  };

  const activeEvent = activeId
    ? days.flatMap((d) => d.events).find((e) => e.id === activeId) ?? null
    : null;

  if (!isGuest && isLoading && !hasLoaded) {
    return <TripCalendarSkeleton />;
  }

  return (
    <div className={styles.root} data-trip-id={tripId} data-dragging={activeId ? "" : undefined}>
      <header className={styles.header}>
        <motion.h1
          key={monthLabel}
          className={styles.monthTitle}
          initial={{ opacity: 0, y: direction * 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          {monthLabel}
        </motion.h1>
        <div className={styles.headerActions} data-alesya-target="calendar-nav">
          <motion.button
            type="button"
            className={styles.navBtn}
            onClick={handlePrev}
            aria-label={t("common.previous", "Назад")}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
          >
            <ChevronLeft size={18} />
          </motion.button>
          <Button size="sm" variant="outline" onClick={handleToday}>
            {t("tripWorkspace.calendar.today", "Сегодня")}
          </Button>
          <motion.button
            type="button"
            className={styles.navBtn}
            onClick={handleNext}
            aria-label={t("common.next", "Вперёд")}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
          >
            <ChevronRight size={18} />
          </motion.button>
        </div>
      </header>

      <DndContext
        sensors={sensors}
        collisionDetection={calendarCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div key={weekOffset} className={styles.weekGrid} data-alesya-target="calendar-grid">
          {days.map((day) => (
            <DayDropZone
              key={day.date}
              day={day}
              selectedDate={selectedDate}
              dateLocale={dateLocale}
              isDragging={activeId !== null}
              onSelectDay={setSelectedDate}
              onAdd={handleAdd}
              onOpenEvent={handleOpenEvent}
              onAlesya={handleAlesya}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }}>
          {activeEvent ? (
            <article
              className={cn(
                styles.eventCard,
                styles.eventCardOverlay,
                styles[`event${activeEvent.type.charAt(0).toUpperCase()}${activeEvent.type.slice(1)}`]
              )}
            >
              <EventCardContent event={activeEvent} />
            </article>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Modal
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        title={
          selectedEvent
            ? t(selectedEvent.tagKey, selectedEvent.tagFallback)
            : undefined
        }
        subtitle={
          selectedEvent
            ? format(parseISO(selectedEvent.date), "EEEE, d MMMM", { locale: dateLocale })
            : undefined
        }
        footer={
          selectedEvent ? (
            <div className={styles.modalActions}>
              <Button variant="outline" onClick={() => setSelectedEvent(null)}>
                {t("common.close", "Закрыть")}
              </Button>
              <Button onClick={handleEventAction}>
                {selectedEvent.type === "flight"
                  ? t("tripWorkspace.calendar.openBooking", "К бронированию")
                  : selectedEvent.type === "activity"
                    ? t("tripWorkspace.calendar.openRoute", "Открыть маршрут")
                    : t("tripWorkspace.calendar.viewDetails", "Подробнее")}
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedEvent && (
          <div className={styles.modalEvent}>
            <article
              className={cn(
                styles.eventCard,
                styles.eventCardStatic,
                styles[`event${selectedEvent.type.charAt(0).toUpperCase()}${selectedEvent.type.slice(1)}`]
              )}
            >
              <EventCardContent event={selectedEvent} />
            </article>
            <p className={styles.modalHint}>
              {t("tripWorkspace.calendar.dragHint", "Перетащите карточку на другой день, чтобы перенести событие")}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
