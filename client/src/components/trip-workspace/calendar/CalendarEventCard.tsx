"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { BedDouble, GripVertical, Plane, UtensilsCrossed, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SafeImage } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { CalendarEvent } from "@/types/tripCalendar";
import { isMovableCalendarEvent, resolveCalendarImageSrc } from "./calendarModel";
import styles from "../TripCalendarView.module.scss";

export function eventTypeClassName(type: CalendarEvent["type"]): string {
  if (type === "flight") return styles.eventFlight;
  if (type === "hotel") return styles.eventHotel;
  return styles.eventActivity;
}

export function EventCardContent({ event }: { event: CalendarEvent }) {
  const { t } = useTranslation();
  const isRestaurant =
    event.tagKey.includes("restaurant") ||
    event.tagKey.includes("lunch") ||
    event.tagKey.includes("dinner") ||
    event.tagKey.includes("breakfast");
  const TypeIcon =
    event.type === "flight" ? Plane : event.type === "hotel" ? BedDouble : isRestaurant ? UtensilsCrossed : null;

  return (
    <>
      {event.image && (
        <div className={styles.eventImageWrap}>
          <SafeImage
            src={resolveCalendarImageSrc(event.image)}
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

export function SortableEventCard({
  event,
  onOpen,
  onDelete,
  isDragOverlay,
  disabled,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
  onDelete: (event: CalendarEvent) => void;
  isDragOverlay?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: event.id,
    disabled,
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
    <div ref={setNodeRef} style={style} className={styles.eventCardWrap}>
      <article
        className={cn(
          styles.eventCard,
          eventTypeClassName(event.type),
          disabled && styles.eventCardStatic,
          isDragging && styles.eventCardDragging,
          isDragOverlay && styles.eventCardOverlay,
        )}
        onClick={handleClick}
      >
        {!isDragOverlay && (
          <button
            type="button"
            className={styles.eventDelete}
            aria-label={t("tripWorkspace.calendar.deleteEvent")}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
              onDelete(event);
            }}
          >
            <X size={14} aria-hidden />
          </button>
        )}
        {!disabled && (
          <button
            type="button"
            className={styles.eventDragHandle}
            {...attributes}
            {...listeners}
            aria-label={t("tripWorkspace.calendar.dragToReorder")}
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical size={17} aria-hidden />
          </button>
        )}
        <EventCardContent event={event} />
      </article>
    </div>
  );
}
