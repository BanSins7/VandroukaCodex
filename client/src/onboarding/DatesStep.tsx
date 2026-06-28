"use client";

import { useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Clock, ToggleLeft, ToggleRight } from "lucide-react";
import type { TravelDates } from "./onboardingTypes";
import styles from "./DatesStep.module.scss";

interface DatesStepProps {
  travelDates: TravelDates;
  onTravelDatesChange: (dates: TravelDates) => void;
}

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

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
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

function MonthCalendar({
  year,
  month,
  startDate,
  endDate,
  today,
  onSelect,
  label,
  onPrev,
  onNext,
}: {
  year: number;
  month: number;
  startDate: Date | null;
  endDate: Date | null;
  today: Date;
  onSelect: (date: Date) => void;
  label: string;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const { t } = useTranslation();
  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);
  const monthLabel = `${t(MONTH_KEYS[month])} ${year}`;

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <div className={styles.monthCol}>
      <div className={styles.monthNav}>
        {onPrev && (
          <button type="button" className={styles.monthChevron} onClick={onPrev} aria-label="Previous month">
            <ChevronLeft size={14} />
          </button>
        )}
        <div className={styles.monthTitleGroup}>
          <span className={styles.monthTitle}>{monthLabel}</span>
          <span className={styles.monthLabel}>{label}</span>
        </div>
        {onNext && (
          <button type="button" className={styles.monthChevron} onClick={onNext} aria-label="Next month">
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      <div className={styles.weekdays}>
        {WEEKDAY_KEYS.map((k) => (
          <span key={k} className={styles.weekdayCell}>{t(k)}</span>
        ))}
      </div>
      <div className={styles.dateGrid}>
        {cells.map((day, i) => {
          if (day === null) {
            return <span key={`e-${i}`} className={styles.dateCell} />;
          }
          const date = new Date(year, month, day);
          const iso = toISO(date);
          const isPast = date < new Date(today.getFullYear(), today.getMonth(), today.getDate());
          const isStart = startDate && isSameDay(date, startDate);
          const isEnd = endDate && isSameDay(date, endDate);
          const isInRange =
            startDate && endDate && date > startDate && date < endDate;
          const isToday = isSameDay(date, today);

          let cellClass = styles.dateCell;
          if (isPast) cellClass += ` ${styles.datePast}`;
          else if (isStart && isEnd) cellClass += ` ${styles.dateSelected} ${styles.dateStartEnd}`;
          else if (isStart) cellClass += ` ${styles.dateSelected} ${styles.dateStart}`;
          else if (isEnd) cellClass += ` ${styles.dateSelected} ${styles.dateEnd}`;
          else if (isInRange) cellClass += ` ${styles.dateInRange}`;
          else if (isToday) cellClass += ` ${styles.dateToday}`;

          return (
            <button
              key={iso}
              type="button"
              className={cellClass}
              onClick={() => !isPast && onSelect(date)}
              disabled={isPast}
              aria-label={iso}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DatesStep({
  travelDates,
  onTravelDatesChange,
}: DatesStepProps) {
  const { t } = useTranslation();
  const today = useMemo(() => new Date(), []);

  const departure = travelDates.departureDate ? fromISO(travelDates.departureDate) : null;
  const returnD = travelDates.returnDate ? fromISO(travelDates.returnDate) : null;

  const [leftMonth, setLeftMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [rightMonth, setRightMonth] = useState(() => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { year: next.getFullYear(), month: next.getMonth() };
  });

  const handlePrevLeft = useCallback(() => {
    setLeftMonth((m) => {
      const d = new Date(m.year, m.month - 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const handleNextLeft = useCallback(() => {
    setLeftMonth((m) => {
      const d = new Date(m.year, m.month + 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
    setRightMonth((m) => {
      const d = new Date(m.year, m.month + 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const handlePrevRight = useCallback(() => {
    setRightMonth((m) => {
      const d = new Date(m.year, m.month - 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
    setLeftMonth((m) => {
      const d = new Date(m.year, m.month - 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const handleNextRight = useCallback(() => {
    setRightMonth((m) => {
      const d = new Date(m.year, m.month + 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const handleDateSelect = useCallback(
    (date: Date) => {
      const iso = toISO(date);
      if (!travelDates.departureDate || (travelDates.departureDate && travelDates.returnDate)) {
        onTravelDatesChange({
          ...travelDates,
          departureDate: iso,
          returnDate: null,
        });
      } else {
        const dep = fromISO(travelDates.departureDate);
        if (date < dep) {
          onTravelDatesChange({
            ...travelDates,
            departureDate: iso,
            returnDate: null,
          });
        } else {
          onTravelDatesChange({
            ...travelDates,
            returnDate: iso,
          });
        }
      }
    },
    [travelDates, onTravelDatesChange]
  );

  const toggleFlexible = useCallback(() => {
    onTravelDatesChange({
      ...travelDates,
      flexibleDates: !travelDates.flexibleDates,
    });
  }, [travelDates, onTravelDatesChange]);

  const tripDays = useMemo(() => {
    if (!departure || !returnD) return null;
    const diffMs = returnD.getTime() - departure.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    return { days: diffDays + 1, nights: diffDays };
  }, [departure, returnD]);

  const durationText = useMemo(() => {
    if (!tripDays) return t("onboarding.selectDates");
    const { days, nights } = tripDays;
    const dayLabel = days === 1 ? t("onboarding.daySingular") : t("onboarding.daysPlural");
    const nightLabel = nights === 1 ? t("onboarding.nightSingular") : t("onboarding.nightsPlural");
    return `${days} ${dayLabel}, ${nights} ${nightLabel}`;
  }, [tripDays, t]);

  return (
    <div className={styles.wrap}>
      <h1 className={styles.title}>{t("onboarding.datesTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.datesSubtitle")}</p>

      <div className={styles.calendarCard}>
        <div className={styles.calendarInner}>
          <MonthCalendar
            year={leftMonth.year}
            month={leftMonth.month}
            startDate={departure}
            endDate={returnD}
            today={today}
            onSelect={handleDateSelect}
            label={t("onboarding.datesDeparture")}
            onPrev={handlePrevLeft}
            onNext={handleNextLeft}
          />
          <div className={styles.divider} />
          <MonthCalendar
            year={rightMonth.year}
            month={rightMonth.month}
            startDate={departure}
            endDate={returnD}
            today={today}
            onSelect={handleDateSelect}
            label={t("onboarding.datesReturn")}
            onPrev={handlePrevRight}
            onNext={handleNextRight}
          />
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
