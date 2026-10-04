"use client";

import { useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, CalendarArrowDown, Trash2 } from "lucide-react";
import { SAMPLE_ACTIVITIES } from "../constants";
import { useActivitiesStore } from "../store/activitiesStore";
import { useRouteStore } from "../store/routeStore";
import type { Activity } from "../types";
import { useTranslation } from "react-i18next";
import { useTripsStore } from "../store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { downloadICS } from "../lib/calendarExport";
import { showToast } from "../lib/toast";
import { toDateInputValue } from "../lib/dateUtils";
import { cn } from "../lib/utils";
import styles from "./ItineraryScreen.module.scss";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ActivityItem {
  id: string;
  name: string;
  category: string;
  duration?: string;
  city?: string;
}

const UNSCHEDULED_ID = "__unscheduled__";

function tripCalendarDate(value?: string | null): Date | null {
  const key = toDateInputValue(value);
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

// ── Sortable chip ─────────────────────────────────────────────────────────────

function SortableChip({
  item,
  onRemove,
  isDayColumn,
}: {
  item: ActivityItem;
  onRemove?: () => void;
  isDayColumn: boolean;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className={cn(styles.chip, isDragging && styles.chipDragging)}>
      <span {...attributes} {...listeners} className={styles.dragHandle} aria-label={t("itinerary.dragHandle")}> 
        <GripVertical size={14} />
      </span>
      <div className={styles.chipBody}>
        <span className={styles.chipName}>{item.name}</span>
        {item.city && <span className={styles.chipCity}>{item.city}</span>}
      </div>
      {isDayColumn && onRemove && (
        <button
          type="button"
          className={styles.chipRemove}
          onClick={onRemove}
          aria-label={t("itinerary.removeFromChip", { name: item.name })}
          title={t("itinerary.removeFromSchedule")}
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}

// ── Droppable day column ──────────────────────────────────────────────────────

function DayColumn({
  dayKey,
  label,
  items,
  onRemoveItem,
}: {
  dayKey: string;
  label: string;
  items: ActivityItem[];
  onRemoveItem: (activityId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={styles.dayCol}>
      <div className={styles.dayHeader}>
        <span className={styles.dayLabel}>{label}</span>
        <span className={styles.dayCount}>{items.length}</span>
      </div>
      <SortableContext id={dayKey} items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div className={cn(styles.dropZone, items.length === 0 && styles.dropZoneEmpty)}>
          {items.length === 0 && (
            <span className={styles.dropHint}>{t("itinerary.dropHint")}</span>
          )}
          {items.map((item) => (
            <SortableChip
              key={item.id}
              item={item}
              isDayColumn
              onRemove={() => onRemoveItem(item.id)}
            />
          ))}
        </div>
      </SortableContext>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function ItineraryScreen({ activities = SAMPLE_ACTIVITIES }: { activities?: Activity[] }) {
  const { t, i18n } = useTranslation();
  const activeTrip = useTripsStore((s) =>
    s.activeTrip ? s.trips.find((t) => t.id === s.activeTrip) ?? null : null
  );
  const updateItinerary = useTripsStore((s) => s.updateItinerary);
  const { selectedActivities } = useRouteStore();
  const { findById } = useActivitiesStore();
  const [guestItinerary, setGuestItinerary] = useState<Record<string, string[]>>({});

  const updateEffectiveItinerary = (dayKey: string, activityIds: string[]) => {
    if (activeTrip) {
      updateItinerary(activeTrip.id, dayKey, activityIds);
    } else {
      setGuestItinerary((prev) => ({ ...prev, [dayKey]: activityIds }));
    }
  };

  const effectiveItinerary = activeTrip?.itinerary ?? guestItinerary;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeContainerId, setActiveContainerId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } })
  );

  // Build day keys from trip dates
  const dayKeys = useMemo<string[]>(() => {
    if (!activeTrip?.startDate || !activeTrip?.endDate) {
      return ["day-0", "day-1", "day-2"];
    }
    const start = tripCalendarDate(activeTrip.startDate);
    const end = tripCalendarDate(activeTrip.endDate);
    if (!start || !end) return ["day-0"];
    const keys: string[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      keys.push(`day-${keys.length}`);
    }
    return keys.length > 0 ? keys : ["day-0"];
  }, [activeTrip?.startDate, activeTrip?.endDate]);

  const getDayLabel = (dayKey: string, index: number): string => {
    if (!activeTrip?.startDate) return t("itinerary.day", { day: index + 1 });
    const d = tripCalendarDate(activeTrip.startDate);
    if (!d) return t("itinerary.day", { day: index + 1 });
    d.setDate(d.getDate() + index);
    return d.toLocaleDateString(i18n.language, { day: "numeric", month: "short", weekday: "short" });
  };

  // Scheduled activity ids per day
  const scheduledByDay = useMemo<Record<string, string[]>>(() => {
    const base: Record<string, string[]> = {};
    for (const k of dayKeys) {
      base[k] = effectiveItinerary[k] ?? [];
    }
    return base;
  }, [effectiveItinerary, dayKeys]);

  const allScheduledIds = useMemo(
    () => Object.values(scheduledByDay).flat(),
    [scheduledByDay]
  );

  // Gather ALL selected/added activity IDs from all data sources:
  // 1. Planner-local routeStore selections
  // 2. Trip memberSelections (what participants added via Planner)
  // 3. Trip activityVotes (voting)
  // 4. AI Guide route points
  const allSelectedActivityIds = useMemo(() => {
    const ids = new Set<string>();

    // From routeStore (Planner local selection)
    selectedActivities.forEach((id) => ids.add(id));

    // From trip memberSelections (all participants)
    if (activeTrip?.route?.memberSelections) {
      Object.values(activeTrip.route.memberSelections).forEach((selection) => {
        (selection as string[]).forEach((id: string) => ids.add(id));
      });
    }

    // From activityVotes
    if (activeTrip?.activityVotes) {
      Object.keys(activeTrip.activityVotes).forEach((id) => ids.add(id));
    }

    // From AI Guide route points — match by name to activity IDs
    if (activeTrip?.route?.points) {
      activeTrip.route.points.forEach((point) => {
        const activity = activities.find(
          (a) => a.name.toLowerCase() === point.name.toLowerCase()
        );
        if (activity) ids.add(activity.id);
      });
    }

    return ids;
  }, [selectedActivities, activeTrip?.route?.memberSelections, activeTrip?.activityVotes, activeTrip?.route?.points, activities]);

  const allSelectedIdsArray = useMemo(() => Array.from(allSelectedActivityIds), [allSelectedActivityIds]);

  const unscheduledIds = useMemo(
    () => (effectiveItinerary[UNSCHEDULED_ID] ?? allSelectedIdsArray.filter((id) => !allScheduledIds.includes(id))),
    [effectiveItinerary, allSelectedIdsArray, allScheduledIds]
  );

  const getActivity = (id: string): ActivityItem | undefined => {
    const a = activities.find((x) => x.id === id);
    if (!a) return undefined;
    return { id: a.id, name: a.name, category: a.category, duration: a.duration, city: a.city };
  };

  const findContainer = (id: string): string | null => {
    if (unscheduledIds.includes(id)) return UNSCHEDULED_ID;
    for (const [k, ids] of Object.entries(scheduledByDay)) {
      if (ids.includes(id)) return k;
    }
    return null;
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    setActiveId(String(active.id));
    setActiveContainerId(findContainer(String(active.id)));
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const overId = String(over.id);
    const sourceContainer = findContainer(String(active.id));
    const destContainer = [UNSCHEDULED_ID, ...dayKeys].includes(overId) ? overId : findContainer(overId);
    if (!sourceContainer || !destContainer || sourceContainer === destContainer) return;

    const aid = String(active.id);
    const newSource = sourceContainer === UNSCHEDULED_ID
      ? unscheduledIds.filter((id) => id !== aid)
      : (scheduledByDay[sourceContainer] ?? []).filter((id) => id !== aid);
    const newDest = destContainer === UNSCHEDULED_ID
      ? [...unscheduledIds, aid]
      : [...(scheduledByDay[destContainer] ?? []), aid];

    if (sourceContainer === UNSCHEDULED_ID) {
      updateEffectiveItinerary(UNSCHEDULED_ID, newSource);
    } else {
      updateEffectiveItinerary(sourceContainer, newSource);
    }
    if (destContainer === UNSCHEDULED_ID) {
      updateEffectiveItinerary(UNSCHEDULED_ID, newDest);
    } else {
      updateEffectiveItinerary(destContainer, newDest);
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    setActiveContainerId(null);
    if (!over) return;

    const overId = String(over.id);
    const aid = String(active.id);
    const container = findContainer(aid);
    if (!container) return;

    // Reorder within same container
    const ids = container === UNSCHEDULED_ID ? unscheduledIds : (scheduledByDay[container] ?? []);
    const oldIndex = ids.indexOf(aid);
    const newIndex = ids.indexOf(overId);
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      updateEffectiveItinerary(container, arrayMove(ids, oldIndex, newIndex));
    }
  };

  const handleRemoveFromDay = (dayKey: string, activityId: string) => {
    const updated = (scheduledByDay[dayKey] ?? []).filter((id) => id !== activityId);
    updateEffectiveItinerary(dayKey, updated);
    const newUnscheduled = [...unscheduledIds, activityId];
    updateEffectiveItinerary(UNSCHEDULED_ID, newUnscheduled);
  };

  const handleExportCalendar = () => {
    if (!activeTrip) return;
    const events = dayKeys.flatMap((dayKey, index) => {
      const ids = scheduledByDay[dayKey] ?? [];
      if (ids.length === 0) return [];
      const base = tripCalendarDate(activeTrip.startDate) ?? new Date();
      base.setDate(base.getDate() + index);
      base.setHours(10, 0, 0, 0);
      return ids.map((id, order) => {
        const a = activities.find((x) => x.id === id);
        const start = new Date(base.getTime() + order * 90 * 60_000);
        return {
          title: a?.name ?? id,
          location: a?.city,
          startDate: start,
          durationMinutes: 90,
        };
      });
    });

    if (events.length === 0) {
      showToast.error(t("itineraryExtra.addFirst"));
      return;
    }
    downloadICS(events, `${activeTrip.name.replace(/\s+/g, "-")}.ics`);
    showToast.success(t("itineraryExtra.exported"));
  };

  const activeItem = activeId ? getActivity(activeId) : null;

  // Show empty state only when there are truly no selections at all
  if (!activeTrip && allSelectedIdsArray.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{t("itineraryExtra.selectTrip")}</p>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.topBar}>
        <h2 className={styles.title}>{t("itineraryExtra.title")}</h2>
        <button
          type="button"
          className={styles.exportBtn}
          onClick={handleExportCalendar}
          title={t("itinerary.exportIcsTitle")}
        >
          <CalendarArrowDown size={14} />
          {t("itinerary.exportIcs")}
        </button>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className={styles.board}>
          {/* Unscheduled pool */}
          <div className={styles.unscheduledCol}>
            <div className={styles.dayHeader}>
              <span className={styles.dayLabel}>{t("itinerary.unscheduled")}</span>
              <span className={styles.dayCount}>{unscheduledIds.length}</span>
            </div>
            <SortableContext
              id={UNSCHEDULED_ID}
              items={unscheduledIds}
              strategy={verticalListSortingStrategy}
            >
              <div className={cn(styles.dropZone, unscheduledIds.length === 0 && styles.dropZoneEmpty)}>
                {unscheduledIds.length === 0 && (
                  <span className={styles.dropHint}>
                    {allSelectedIdsArray.length === 0
                      ? t("itineraryExtra.addFromPlanner")
                      : t("itineraryExtra.allScheduled")}
                  </span>
                )}
                {unscheduledIds.map((id) => {
                  const item = getActivity(id);
                  if (!item) return null;
                  return (
                    <div key={id} className={styles.chipRow}>
                      <SortableChip item={item} isDayColumn={false} />
                      {/* Mobile fallback: tap to assign to a day */}
                      <button
                        type="button"
                        className={styles.addToDayBtn}
                        title={t("itineraryExtra.addToFirstDay")}
                        onClick={() => {
                          const firstDay = dayKeys[0];
                          if (!firstDay) return;
                          const current = scheduledByDay[firstDay] ?? [];
                          updateEffectiveItinerary(firstDay, [...current, id]);
                          updateEffectiveItinerary(UNSCHEDULED_ID, unscheduledIds.filter((x) => x !== id));
                        }}
                      >
                        <CalendarArrowDown size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </SortableContext>
          </div>

          {/* Day columns */}
          {dayKeys.map((dayKey, index) => {
            const ids = scheduledByDay[dayKey] ?? [];
            const items = ids.map(getActivity).filter(Boolean) as ActivityItem[];
            return (
              <DayColumn
                key={dayKey}
                dayKey={dayKey}
                label={getDayLabel(dayKey, index)}
                items={items}
                onRemoveItem={(aid) => handleRemoveFromDay(dayKey, aid)}
              />
            );
          })}
        </div>

        <DragOverlay>
          {activeItem && (
            <div className={cn(styles.chip, styles.chipOverlay)}>
              <GripVertical size={14} className={styles.dragHandle} />
              <div className={styles.chipBody}>
                <span className={styles.chipName}>{activeItem.name}</span>
                {activeItem.city && <span className={styles.chipCity}>{activeItem.city}</span>}
              </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
