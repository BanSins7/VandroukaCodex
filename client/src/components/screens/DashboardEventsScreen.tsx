"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, CalendarDays, MapPin, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { allEvents, CATEGORIES, eventCategoryId, eventsForCalendarSelectionAcrossYears, isAnnualSourceEvent, eventDateConfirmedForYear, annualEventDateNotice, type EventCategoryId } from "@/landing/data/eventsData";
import { useCmsEvents } from "@/landing/lib/cmsContent";
import { useLandingCalendar } from "@/landing/lib/useLandingCalendar";
import { parseCalendarDate } from "@/landing/lib/calendar";
import { localizeEvent, localizedEventCategory } from "@/i18n/publicContent";
import { BROWSER_LOCALE_TAGS, normalizeAppLocale, withLocale } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import { useTripsStore } from "@/store/tripsStore";
import { addCalendarEventToTrip, eventHasRouteCoordinates } from "@/lib/calendarEventRoute";
import { showToast } from "@/lib/toast";
import styles from "./DashboardEventsScreen.module.scss";

const ITEM_HEIGHT = 76;
const WHEEL_STEP_DELAY_MS = 300;

export function DashboardEventsScreen() {
  const { t, i18n } = useTranslation();
  const locale = normalizeAppLocale(i18n.language);
  const localeTag = BROWSER_LOCALE_TAGS[locale];
  const cmsEvents = useCmsEvents(allEvents);
  const {
    yearDays,
    todayIndex,
    scrollIndex,
    setScrollIndex,
    currentMonth,
    months,
    weekday,
    scrollToMonth,
  } = useLandingCalendar(localeTag);
  const [selectedCategories, setSelectedCategories] = useState<EventCategoryId[]>([]);
  const [monthOpen, setMonthOpen] = useState(false);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const lastWheelStepAt = useRef(0);
  const initialEventFocusDone = useRef(false);
  const activeTripId = useTripsStore((state) => state.activeTrip);
  const [addingEventId, setAddingEventId] = useState<string | null>(null);

  const addEventToRoute = useCallback(async (event: (typeof allEvents)[number]) => {
    if (!activeTripId) {
      showToast.info(t("publicUi.selectTripBeforeEvent"));
      return;
    }
    if (!eventHasRouteCoordinates(event) || addingEventId) return;

    setAddingEventId(event.id);
    try {
      await addCalendarEventToTrip(event, activeTripId);
      showToast.success(
        t("tripWorkspace.route.nearbySuggestion.added", { name: localizeEvent(event, locale).title }),
      );
    } catch (error) {
      if (error instanceof Error && error.message === "EVENT_OUTSIDE_TRIP") {
        showToast.info(t("publicUi.eventDateOutsideTrip"));
      } else {
        showToast.error(t("tripWorkspace.route.nearbySuggestion.addError"));
      }
    } finally {
      setAddingEventId(null);
    }
  }, [activeTripId, addingEventId, locale, t]);

  const handleWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    const now = Date.now();
    if (event.deltaY === 0 || now - lastWheelStepAt.current < WHEEL_STEP_DELAY_MS) return;
    lastWheelStepAt.current = now;
    setScrollIndex((current) => Math.min(yearDays.length - 1, Math.max(0, current + (event.deltaY > 0 ? 1 : -1))));
  }, [setScrollIndex, yearDays.length]);

  useEffect(() => {
    const node = timelineRef.current;
    if (!node) return;
    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => node.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  const visibleDate = yearDays[scrollIndex]?.value ?? new Date();
  const sourceEvents = useMemo(() => cmsEvents.filter((event) => event.status !== "draft"), [cmsEvents]);
  const selection = eventsForCalendarSelectionAcrossYears(sourceEvents, visibleDate, selectedCategories, 9);
  const events = selection.events.map((event) => localizeEvent(event, locale));

  useEffect(() => {
    if (initialEventFocusDone.current || !sourceEvents.length || !yearDays.length) return;
    if (eventsForCalendarSelectionAcrossYears(sourceEvents, visibleDate, [], 1).events.length > 0) {
      initialEventFocusDone.current = true;
      return;
    }

    const firstDatedEvent = sourceEvents
      .map((event) => parseCalendarDate(event.eventDate))
      .filter((date): date is Date => Boolean(date))
      .sort((left, right) => left.getTime() - right.getTime())[0];

    if (!firstDatedEvent) {
      initialEventFocusDone.current = true;
      return;
    }

    const targetIndex = yearDays.findIndex((day) =>
      day.month === firstDatedEvent.getMonth() && day.date === firstDatedEvent.getDate(),
    );
    if (targetIndex >= 0) setScrollIndex(targetIndex);
    initialEventFocusDone.current = true;
  }, [setScrollIndex, visibleDate, sourceEvents, yearDays]);

  const allFilteredEvents = useMemo(
    () => sourceEvents
      .filter((event) => selectedCategories.length === 0 || selectedCategories.includes(eventCategoryId(event.category)))
      .slice()
      .sort((left, right) => {
        const leftDate = parseCalendarDate(left.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const rightDate = parseCalendarDate(right.eventDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return leftDate - rightDate || left.title.localeCompare(right.title, "ru");
      })
      .map((event) => localizeEvent(event, locale)),
    [locale, selectedCategories, sourceEvents],
  );

  const toggleCategory = (category: EventCategoryId) => {
    setSelectedCategories((current) => current.includes(category)
      ? current.filter((value) => value !== category)
      : [...current, category]);
  };

  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}><CalendarDays size={16} aria-hidden />{t("nav.events")}</div>
          <h1>{t("events.dashboardTitle")}</h1>
          <p>{t("events.dashboardSubtitle")}</p>
        </div>
      </header>

      <div className={styles.categoryRow} aria-label={t("events.dashboardCategories")}>
        {CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            className={cn(styles.categoryBtn, selectedCategories.includes(category) && styles.categoryBtnActive)}
            onClick={() => toggleCategory(category)}
            aria-pressed={selectedCategories.includes(category)}
          >
            {localizedEventCategory(category, locale)}
          </button>
        ))}
      </div>

      <section className={styles.calendarCard}>
        <aside className={styles.datePanel}>
          <div className={styles.monthSelectWrap}>
            <button type="button" className={styles.monthSelect} onClick={() => setMonthOpen((value) => !value)} aria-expanded={monthOpen}>
              <span>{months[currentMonth]}</span>
              <ChevronDown size={18} className={cn(monthOpen && styles.chevronOpen)} />
            </button>
            {monthOpen && (
              <div className={styles.monthMenu}>
                {months.map((month, index) => (
                  <button
                    key={`${month}-${index}`}
                    type="button"
                    className={cn(styles.monthOption, currentMonth === index && styles.monthOptionActive)}
                    onClick={() => { scrollToMonth(index); setMonthOpen(false); }}
                  >
                    {month}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={styles.dateWheelShell}>
            <div className={styles.wheelControls}>
              <button type="button" onClick={() => setScrollIndex((value) => Math.max(0, value - 1))} aria-label={t("common.previous")}> <ChevronUp size={20} /> </button>
              <button type="button" onClick={() => setScrollIndex((value) => Math.min(yearDays.length - 1, value + 1))} aria-label={t("common.next")}> <ChevronDown size={20} /> </button>
            </div>
            <div ref={timelineRef} className={styles.dateWheel}>
              <div className={styles.activeDateGuide} aria-hidden />
              {yearDays.map((day) => {
                const diff = day.index - scrollIndex;
                if (Math.abs(diff) > 3) return null;
                const active = diff === 0;
                return (
                  <button
                    key={day.index}
                    type="button"
                    className={cn(styles.dateItem, active && styles.dateItemActive)}
                    style={{ transform: `translateY(${diff * ITEM_HEIGHT}px)` }}
                    onClick={() => setScrollIndex(day.index)}
                    aria-current={day.index === todayIndex ? "date" : undefined}
                  >
                    <strong>{String(day.date).padStart(2, "0")}</strong>
                    <span>{weekday(day.value)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <div className={styles.eventsPanel}>
          <div className={styles.eventsHead}>
            <div>
              <span>{selection.mode === "seasonal" ? annualEventDateNotice(locale) : t("events.onSelectedDay")}</span>
              <strong>{new Intl.DateTimeFormat(localeTag, { day: "numeric", month: "long" }).format(visibleDate)}</strong>
            </div>
            <Link href={withLocale("/events", locale)} className={styles.openAll}>{t("events.viewAll")}</Link>
          </div>

          {events.length > 0 ? (
            <div className={styles.grid}>
              {events.map((event) => (
                <article key={event.id} className={styles.eventCard}>
                  <Link
                    href={withLocale(`/event/${event.id}`, locale)}
                    className={styles.eventCardLink}
                  >
                    <div className={styles.imageWrap}>
                      {event.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={event.image} alt={event.title} loading="lazy" />
                      ) : (
                        <div
                          className={styles.imagePlaceholder}
                          role="img" aria-label={t("publicUi.photoUnavailable")}
                        />
                      )}
                      <span className={styles.eventCategory}>{event.category}</span>
                    </div>
                    <div className={styles.eventBody}>
                      <h2>{event.title}</h2>
                      {isAnnualSourceEvent(event) && !eventDateConfirmedForYear(event, visibleDate.getFullYear()) ? (
                        <p className={styles.mobileAnnualNotice}>{annualEventDateNotice(locale)}</p>
                      ) : null}
                      {event.location ? (
                        <p><MapPin size={14} aria-hidden />{event.location}</p>
                      ) : null}
                    </div>
                  </Link>

                  {eventHasRouteCoordinates(event) ? (
                    <div className={styles.eventActions}>
                      <button
                        type="button"
                        className={styles.addToRouteBtn}
                        disabled={addingEventId === event.id}
                        onClick={() => void addEventToRoute(event)}
                      >
                        <Plus size={14} aria-hidden />
                        {addingEventId === event.id
                          ? t("common.loading")
                          : t("tripWorkspace.locations.addToRoute")}
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          ) : (
            <div className={styles.empty}>{t("events.empty")}</div>
          )}
        </div>
      </section>

      <section className={styles.allEventsSection}>
        <div className={styles.allEventsHead}>
          <div>
            <h2>{t("events.dashboardAllEvents", { count: allFilteredEvents.length })}</h2>
            <p>{t("events.dashboardAllEventsHint")}</p>
          </div>
        </div>
        <div className={styles.allEventsGrid}>
          {allFilteredEvents.map((event) => (
            <article key={`all-${event.id}`} className={styles.eventCard}>
              <Link
                href={withLocale(`/event/${event.id}`, locale)}
                className={styles.eventCardLink}
              >
                <div className={styles.imageWrap}>
                  {event.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={event.image} alt={event.title} loading="lazy" />
                  ) : (
                    <div
                      className={styles.imagePlaceholder}
                      role="img" aria-label={t("publicUi.photoUnavailable")}
                    />
                  )}
                  <span className={styles.eventCategory}>{event.category}</span>
                </div>
                <div className={styles.eventBody}>
                  <h2>{event.title}</h2>
                  <div className={styles.eventMeta}>
                    {event.dateLabel ? (
                      <span><CalendarDays size={14} aria-hidden />{event.dateLabel}</span>
                    ) : null}
                    {event.location ? (
                      <span><MapPin size={14} aria-hidden />{event.location}</span>
                    ) : null}
                  </div>
                </div>
              </Link>

              {eventHasRouteCoordinates(event) ? (
                <div className={styles.eventActions}>
                  <button
                    type="button"
                    className={styles.addToRouteBtn}
                    disabled={addingEventId === event.id}
                    onClick={() => void addEventToRoute(event)}
                  >
                    <Plus size={14} aria-hidden />
                    {addingEventId === event.id
                      ? t("common.loading")
                      : t("tripWorkspace.locations.addToRoute")}
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
