"use client";

import { format, parseISO, type Locale } from "date-fns";
import dynamic from "next/dynamic";
import { useTranslation } from "react-i18next";
import { Button, Input, Modal } from "@/components/ui";
import { normalizeAppLocale } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { EventCardContent } from "./CalendarEventCard";
import { NEW_EVENT_KIND_OPTIONS, isRouteCalendarEvent, type NewCalendarEventKind } from "./calendarModel";
import type { CreateCalendarEventForm } from "./useCreateCalendarEvent";
import type { SelectedCalendarEvent } from "./useSelectedCalendarEvent";
import styles from "../TripCalendarView.module.scss";

const CalendarPointPickerMap = dynamic(
  () => import("../CalendarPointPickerMap").then((module) => ({ default: module.CalendarPointPickerMap })),
  { ssr: false },
);

export function CalendarEventDialog({
  selection,
  dateLocale,
  onOpenRoute,
}: {
  selection: SelectedCalendarEvent;
  dateLocale: Locale;
  onOpenRoute: () => void;
}) {
  const { t } = useTranslation();
  const {
    handleSaveSelectedEventTime,
    savingSelectedEvent,
    selectedEvent,
    selectedEventTime,
    setSelectedEvent,
    setSelectedEventTime,
  } = selection;

  return (
    <Modal
      open={selectedEvent !== null}
      onClose={() => setSelectedEvent(null)}
      title={selectedEvent ? t(selectedEvent.tagKey, selectedEvent.tagFallback) : undefined}
      subtitle={
        selectedEvent ? format(parseISO(selectedEvent.date), "EEEE, d MMMM", { locale: dateLocale }) : undefined
      }
      footer={
        selectedEvent ? (
          <div className={styles.modalActions}>
            <Button variant="outline" onClick={() => setSelectedEvent(null)} disabled={savingSelectedEvent}>
              {t("common.close")}
            </Button>
            <Button variant="outline" onClick={() => void handleSaveSelectedEventTime()} disabled={savingSelectedEvent}>
              {savingSelectedEvent ? t("common.saving") : t("tripWorkspace.calendar.saveTime")}
            </Button>
            {(selectedEvent.type === "flight" ||
              selectedEvent.type === "activity" ||
              selectedEvent.type === "walk" ||
              selectedEvent.type === "route-stop" ||
              selectedEvent.type === "restaurant" ||
              selectedEvent.type === "fuel" ||
              isRouteCalendarEvent(selectedEvent)) && (
              <Button onClick={onOpenRoute} disabled={savingSelectedEvent}>
                {t("tripWorkspace.calendar.openRoute")}
              </Button>
            )}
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
              styles[`event${selectedEvent.type.charAt(0).toUpperCase()}${selectedEvent.type.slice(1)}`],
            )}
          >
            <EventCardContent event={selectedEvent} />
          </article>
          <div className={styles.eventTimeEditor}>
            <Input
              label={t("tripWorkspace.calendar.createEventTimeLabel")}
              type="time"
              value={selectedEventTime}
              onChange={(event) => setSelectedEventTime(event.target.value || "10:00")}
              disabled={savingSelectedEvent}
            />
            <p>{t("tripWorkspace.calendar.timeEditHint")}</p>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function CreateCalendarEventDialog({
  form,
  dateLocale,
  routePickerCoordinates,
}: {
  form: CreateCalendarEventForm;
  dateLocale: Locale;
  routePickerCoordinates: [number, number][];
}) {
  const { t, i18n } = useTranslation();
  const skipCoordinatesLabel = { ru: "Пропустить", be: "Прапусціць", en: "Skip", zh: "跳过" }[
    normalizeAppLocale(i18n.language)
  ];
  const {
    addEventCoordinates,
    addEventDate,
    addEventKind,
    addEventMapStep,
    addEventNotes,
    addEventOpen,
    addEventTime,
    addEventTitle,
    handleCloseAddEvent,
    handleSaveNewEvent,
    savingEvent,
    setAddEventCoordinates,
    setAddEventKind,
    setAddEventMapStep,
    setAddEventNotes,
    setAddEventTime,
    setAddEventTitle,
  } = form;

  return (
    <Modal
      open={addEventOpen}
      onClose={handleCloseAddEvent}
      title={t("tripWorkspace.calendar.createEventTitle")}
      subtitle={addEventDate ? format(parseISO(addEventDate), "EEEE, d MMMM", { locale: dateLocale }) : undefined}
      footer={
        <div className={styles.modalActions}>
          <Button
            variant="outline"
            onClick={() => {
              if (addEventMapStep) {
                setAddEventMapStep(false);
                setAddEventCoordinates(null);
                return;
              }
              handleCloseAddEvent();
            }}
            disabled={savingEvent}
          >
            {addEventMapStep ? t("common.back") : t("common.cancel")}
          </Button>
          {addEventMapStep && (
            <Button variant="outline" onClick={() => void handleSaveNewEvent(true)} disabled={savingEvent}>
              {skipCoordinatesLabel}
            </Button>
          )}
          <Button
            className={styles.addEventSaveButton}
            onClick={() => void handleSaveNewEvent()}
            disabled={savingEvent || (addEventMapStep && !addEventCoordinates)}
          >
            {addEventMapStep ? t("common.confirm") : t("tripWorkspace.calendar.createEventSave")}
          </Button>
        </div>
      }
    >
      {addEventMapStep ? (
        <div className={styles.mapPickerStep}>
          <p className={styles.mapPickerHint}>{t("tripWorkspace.calendar.mapPointHint")}</p>
          <CalendarPointPickerMap
            routeCoordinates={routePickerCoordinates}
            selected={addEventCoordinates}
            onSelect={setAddEventCoordinates}
          />
          {addEventCoordinates ? (
            <p className={styles.mapPickerCoordinates}>
              {addEventCoordinates[0].toFixed(5)}, {addEventCoordinates[1].toFixed(5)}
            </p>
          ) : null}
        </div>
      ) : (
        <div className={styles.createEventForm}>
          <label className={styles.eventTypeField}>
            <span>{t("tripWorkspace.calendar.createEventTypeLabel")}</span>
            <select
              value={addEventKind}
              onChange={(e) => setAddEventKind(e.target.value as NewCalendarEventKind)}
              className={styles.eventTypeSelect}
            >
              {NEW_EVENT_KIND_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
          </label>
          <Input
            label={t("tripWorkspace.calendar.createEventTitleLabel")}
            value={addEventTitle}
            onChange={(e) => setAddEventTitle(e.target.value)}
            autoFocus
          />
          <Input
            label={t("tripWorkspace.calendar.createEventTimeLabel")}
            type="time"
            value={addEventTime}
            onChange={(e) => setAddEventTime(e.target.value || "10:00")}
          />
          <Input
            label={t("tripWorkspace.calendar.createEventNotesLabel")}
            value={addEventNotes}
            onChange={(e) => setAddEventNotes(e.target.value)}
            placeholder={t("tripWorkspace.calendar.createEventNotesPlaceholder")}
          />
        </div>
      )}
    </Modal>
  );
}
