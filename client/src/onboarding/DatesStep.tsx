"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Clock, ToggleLeft, ToggleRight } from "lucide-react";
import type { TravelDates } from "./onboardingTypes";
import styles from "./DatesStep.module.scss";

interface DatesStepProps {
  travelDates: TravelDates;
  onTravelDatesChange: (dates: TravelDates) => void;
}

type DragTarget = "start" | "end";

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function fromISO(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatDate(date: Date | null, locale: string): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

const WEEKDAY_KEYS = [
  "onboarding.weekdaySun",
  "onboarding.weekdayMon",
  "onboarding.weekdayTue",
  "onboarding.weekdayWed",
  "onboarding.weekdayThu",
  "onboarding.weekdayFri",
  "onboarding.weekdaySat",
];

const MONTH_KEYS = [
  "onboarding.monthJan",
  "onboarding.monthFeb",
  "onboarding.monthMar",
  "onboarding.monthApr",
  "onboarding.monthMay",
  "onboarding.monthJun",
  "onboarding.monthJul",
  "onboarding.monthAug",
  "onboarding.monthSep",
  "onboarding.monthOct",
  "onboarding.monthNov",
  "onboarding.monthDec",
];

function isValidRange(start: Date | null, end: Date | null): boolean {
  return Boolean(start && end && end.getTime() >= start.getTime());
}

export function DatesStep({
  travelDates,
  onTravelDatesChange,
}: DatesStepProps) {
  const { t, i18n } = useTranslation();
  const today = useMemo(() => startOfDay(new Date()), []);
  const departureIso = travelDates.departureDate ?? travelDates.startDate;
  const returnIso = travelDates.returnDate ?? travelDates.endDate;
  const departure = departureIso ? fromISO(departureIso) : null;
  const returnD = returnIso ? fromISO(returnIso) : null;
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const base = departure ?? today;
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const dragChangedRef = useRef(false);

  const daysInMonth = getDaysInMonth(visibleMonth.year, visibleMonth.month);
  const firstDay = getFirstDayOfWeek(visibleMonth.year, visibleMonth.month);
  const monthLabel = `${t(MONTH_KEYS[visibleMonth.month])} ${visibleMonth.year}`;

  const cells = useMemo(() => {
    const next: (number | null)[] = [];
    for (let i = 0; i < firstDay; i += 1) next.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) next.push(d);
    return next;
  }, [daysInMonth, firstDay]);

  const updateDates = useCallback(
    (nextStart: Date | null, nextEnd: Date | null) => {
      onTravelDatesChange({
        ...travelDates,
        startDate: nextStart ? toISO(nextStart) : null,
        endDate: nextEnd ? toISO(nextEnd) : null,
        departureDate: nextStart ? toISO(nextStart) : null,
        returnDate: nextEnd ? toISO(nextEnd) : null,
      });
    },
    [onTravelDatesChange, travelDates],
  );

  const selectDate = useCallback(
    (date: Date) => {
      if (date < today) return;
      if (!departure || returnD) {
        updateDates(date, null);
        return;
      }
      if (date < departure) {
        updateDates(date, null);
        return;
      }
      updateDates(departure, date);
    },
    [departure, returnD, today, updateDates],
  );

  const toggleFlexible = useCallback(() => {
    onTravelDatesChange({
      ...travelDates,
      flexibleDates: !travelDates.flexibleDates,
    });
  }, [travelDates, onTravelDatesChange]);

  const moveMonth = useCallback((delta: number) => {
    setVisibleMonth((m) => {
      const d = new Date(m.year, m.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const applyDragDate = useCallback(
    (date: Date) => {
      if (!dragTarget || date < today) return;
      if (dragTarget === "start") {
        if (returnD && date > returnD) return;
        dragChangedRef.current = true;
        updateDates(date, returnD);
        return;
      }
      if (!departure || date < departure) return;
      dragChangedRef.current = true;
      updateDates(departure, date);
    },
    [departure, dragTarget, returnD, today, updateDates],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!dragTarget) return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const dateEl = target?.closest<HTMLElement>("[data-date]");
      const iso = dateEl?.dataset.date;
      if (!iso) return;
      applyDragDate(fromISO(iso));
    },
    [applyDragDate, dragTarget],
  );

  const stopDrag = useCallback(() => {
    setDragTarget(null);
  }, []);

  const tripDays = useMemo(() => {
    if (!isValidRange(departure, returnD) || !departure || !returnD) return null;
    const diffMs = returnD.getTime() - departure.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    return { days: diffDays + 1, nights: diffDays };
  }, [departure, returnD]);

  const helperText = useMemo(() => {
    if (!departure) return t("onboarding.selectDepartureDate");
    if (!returnD) return t("onboarding.selectTourEndDate");
    return t("onboarding.dragToAdjustDates");
  }, [departure, returnD, t]);

  const durationText = useMemo(() => {
    if (!tripDays) return t("onboarding.invalidDateRange");
    return `${tripDays.days} ${t("onboarding.days")}, ${tripDays.nights} ${t("onboarding.nights")}`;
  }, [tripDays, t]);

  const rangeIsValid = isValidRange(departure, returnD);

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.datesTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.datesSubtitle")}</p>

      <div className={styles.calendarCard}>
        <div className={styles.helperRow}>
          <span className={styles.helperText}>{helperText}</span>
        </div>

        <div className={styles.monthNav}>
          <button
            type="button"
            className={styles.monthChevron}
            onClick={() => moveMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <span className={styles.monthTitle}>{monthLabel}</span>
          <button
            type="button"
            className={styles.monthChevron}
            onClick={() => moveMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div
          className={`${styles.dateGridWrap} ${dragTarget ? styles.dragging : ""}`}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onPointerLeave={stopDrag}
        >
          <div className={styles.weekdays}>
            {WEEKDAY_KEYS.map((k) => (
              <span key={k} className={styles.weekdayCell}>{t(k)}</span>
            ))}
          </div>
          <div className={styles.dateGrid}>
            {cells.map((day, i) => {
              if (day === null) return <span key={`e-${i}`} className={styles.dateCell} />;

              const date = new Date(visibleMonth.year, visibleMonth.month, day);
              const iso = toISO(date);
              const isPast = date < today;
              const isStart = departure && isSameDay(date, departure);
              const isEnd = returnD && isSameDay(date, returnD);
              const isInRange = departure && returnD && date > departure && date < returnD;
              const isToday = isSameDay(date, today);
              const isFirstInRange = isInRange && isSameDay(new Date(date.getTime() - 86400000), departure);
              const isLastInRange = isInRange && isSameDay(new Date(date.getTime() + 86400000), returnD);
              const canDrag = Boolean((isStart || isEnd) && rangeIsValid);

              let cellClass = styles.dateCell;
              if (isPast) cellClass += ` ${styles.datePast}`;
              else if (isStart && isEnd) cellClass += ` ${styles.dateSelected} ${styles.dateStartEnd}`;
              else if (isStart) cellClass += ` ${styles.dateSelected} ${styles.dateStart}`;
              else if (isEnd) cellClass += ` ${styles.dateSelected} ${styles.dateEnd}`;
              else if (isInRange) {
                cellClass += ` ${styles.dateInRange}`;
                if (isFirstInRange) cellClass += ` ${styles.dateInRangeStart}`;
                if (isLastInRange) cellClass += ` ${styles.dateInRangeEnd}`;
              }
              else if (isToday) cellClass += ` ${styles.dateToday}`;
              if (canDrag) cellClass += ` ${styles.dateDraggable}`;

              return (
                <button
                  key={iso}
                  type="button"
                  className={cellClass}
                  onClick={() => {
                    if (dragChangedRef.current) {
                      dragChangedRef.current = false;
                      return;
                    }
                    selectDate(date);
                  }}
                  onPointerDown={(event) => {
                    if (!canDrag) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    dragChangedRef.current = false;
                    setDragTarget(isStart ? "start" : "end");
                  }}
                  disabled={isPast}
                  data-date={iso}
                  aria-label={iso}
                >
                  <span className={styles.dateNumber}>{day}</span>
                  {canDrag && <span className={styles.dragHandle} aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.selectionSummary}>
          <div className={styles.summaryItem}>
            <span>{t("onboarding.departureDate")}</span>
            <strong>{formatDate(departure, i18n.language)}</strong>
          </div>
          <div className={styles.summaryItem}>
            <span>{t("onboarding.endDate")}</span>
            <strong>{formatDate(returnD, i18n.language)}</strong>
          </div>
        </div>
      </div>

      <div className={styles.durationCard}>
        <div className={styles.durationLeft}>
          <div className={styles.durationIcon}>
            <Clock size={16} />
          </div>
          <div className={styles.durationInfo}>
            <span className={styles.durationLabel}>{t("onboarding.tripDuration")}</span>
            <span className={styles.durationValue}>{durationText}</span>
          </div>
        </div>
        <div className={styles.durationRight}>
          <div className={styles.flexToggle}>
            <span className={styles.flexLabel}>{t("onboarding.flexibleDates")}</span>
            <span className={styles.flexHint}>{t("onboarding.flexibleHint")}</span>
          </div>
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={toggleFlexible}
            aria-pressed={travelDates.flexibleDates}
            aria-label={t("onboarding.flexibleDates")}
          >
            {travelDates.flexibleDates ? <ToggleRight size={28} /> : <ToggleLeft size={28} />}
          </button>
        </div>
      </div>
    </div>
  );
}
