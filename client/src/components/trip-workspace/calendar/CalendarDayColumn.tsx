"use client";

import { useDndContext, useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { format, parseISO, type Locale } from "date-fns";
import { Plus, UtensilsCrossed } from "lucide-react";
import { motion } from "motion/react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { CalendarDay, CalendarEvent } from "@/types/tripCalendar";
import { SortableEventCard } from "./CalendarEventCard";
import { isMovableCalendarEvent } from "./calendarModel";
import styles from "../TripCalendarView.module.scss";

export function CalendarDayColumn({
  day,
  selectedDate,
  dateLocale,
  isDragging,
  onSelectDay,
  onAdd,
  onOpenEvent,
  onDeleteEvent,
  onAlesya,
}: {
  day: CalendarDay;
  selectedDate: string | null;
  dateLocale: Locale;
  isDragging: boolean;
  onSelectDay: (date: string) => void;
  onAdd: (date: string) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (event: CalendarEvent) => void;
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
    isOver || over?.id === day.date || (over?.id != null && day.events.some((event) => event.id === over.id));

  return (
    <section
      className={cn(
        styles.dayColumn,
        day.isHighlighted && styles.dayColumnHighlighted,
        isSelected && styles.dayColumnSelected,
        isDropTarget && styles.dayColumnDropTarget,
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
          <SortableContext id={day.date} items={day.events.map((e) => e.id)} strategy={verticalListSortingStrategy}>
            {day.events.length > 0 ? (
              <div className={styles.eventList}>
                {day.events.map((event) => (
                  <SortableEventCard
                    key={event.id}
                    event={event}
                    onOpen={onOpenEvent}
                    onDelete={onDeleteEvent}
                    disabled={!isMovableCalendarEvent(event)}
                  />
                ))}
              </div>
            ) : (
              <button
                type="button"
                className={cn(
                  styles.dropPlaceholder,
                  isDragging && styles.dropPlaceholderActive,
                  day.emptyState === "noPlans" && styles.dropPlaceholderMuted,
                )}
                onClick={() => !isDragging && onAdd(day.date)}
                disabled={isDragging}
              >
                {isDragging ? (
                  <span className={styles.dropHint}>{t("tripWorkspace.calendar.dropHere")}</span>
                ) : day.emptyState === "noPlans" ? (
                  <>
                    <span>{t("tripWorkspace.calendar.noPlans")}</span>
                    <span className={styles.emptyStateHint}>{t("tripWorkspace.calendar.tapToAdd")}</span>
                  </>
                ) : (
                  <>
                    <Plus size={18} aria-hidden />
                    <span className={styles.addSlotLabel}>{t("tripWorkspace.calendar.addEvent")}</span>
                  </>
                )}
              </button>
            )}
            {day.events.length > 0 && !isDragging && (
              <button
                type="button"
                className={styles.addEventBtn}
                onClick={() => onAdd(day.date)}
                aria-label={t("tripWorkspace.calendar.addEvent")}
              >
                <Plus size={14} aria-hidden />
                <span>{t("tripWorkspace.calendar.addEvent")}</span>
              </button>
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
