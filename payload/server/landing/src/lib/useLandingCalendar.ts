"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { buildCalendarYear, calendarDayIndex } from "./calendar";

export function useLandingCalendar(localeTag: string, initialYear?: number) {
  const [today, setToday] = useState(() => new Date());
  const [year, setYearState] = useState(() => initialYear ?? new Date().getFullYear());
  const yearDays = useMemo(() => buildCalendarYear(year), [year]);
  const todayIndex = useMemo(
    () => (year === today.getFullYear() ? calendarDayIndex(yearDays, today) : -1),
    [today, year, yearDays],
  );
  const [scrollIndex, setScrollIndex] = useState(() => {
    const initial = new Date();
    const targetYear = initialYear ?? initial.getFullYear();
    const days = buildCalendarYear(targetYear);
    return targetYear === initial.getFullYear() ? calendarDayIndex(days, initial) : 0;
  });

  useEffect(() => {
    const current = new Date();
    setToday(current);
    if (initialYear == null) {
      setYearState(current.getFullYear());
      setScrollIndex(calendarDayIndex(buildCalendarYear(current.getFullYear()), current));
    }
  }, [initialYear]);

  const setYear = useCallback((nextYear: number) => {
    const safeYear = Math.min(2100, Math.max(2000, Math.trunc(nextYear)));
    const current = new Date();
    const nextDays = buildCalendarYear(safeYear);
    setYearState(safeYear);
    setScrollIndex(
      safeYear === current.getFullYear()
        ? calendarDayIndex(nextDays, current)
        : 0,
    );
  }, []);

  const months = useMemo(
    () =>
      Array.from({ length: 12 }, (_, month) =>
        new Intl.DateTimeFormat(localeTag, { month: "long" }).format(
          new Date(year, month, 1, 12, 0, 0, 0),
        ),
      ),
    [localeTag, year],
  );

  const weekday = useCallback(
    (date: Date) =>
      new Intl.DateTimeFormat(localeTag, { weekday: "short" }).format(date),
    [localeTag],
  );

  const clampedScrollIndex = Math.min(Math.max(scrollIndex, 0), Math.max(0, yearDays.length - 1));
  const currentMonth = yearDays[clampedScrollIndex]?.month ?? 0;

  const scrollToMonth = useCallback(
    (monthIndex: number) => {
      const firstDayIndex = yearDays.findIndex((day) => day.month === monthIndex);
      if (firstDayIndex >= 0) setScrollIndex(firstDayIndex);
    },
    [yearDays],
  );

  return {
    today,
    year,
    setYear,
    yearDays,
    todayIndex,
    scrollIndex: clampedScrollIndex,
    setScrollIndex,
    currentMonth,
    months,
    weekday,
    scrollToMonth,
  };
}
