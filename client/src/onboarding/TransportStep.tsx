"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Bus, Car, ExternalLink, Route, Split, Train } from "lucide-react";
import {
  catalogCleanName,
  catalogDisplayName,
  fetchCatalogLocationsByIds,
} from "@/lib/catalogLocations";
import { buildTransportSegmentActionUrl } from "@/lib/onboardingTransportLinks";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type {
  PreferredTransport,
  RouteStop,
  TransportSegment,
  TransportState,
  TravelDates,
} from "./onboardingTypes";
import styles from "./TransportStep.module.scss";

interface TransportStepProps {
  transport: TransportState;
  routeStops: RouteStop[];
  travelDates: TravelDates;
  onTransportChange: (state: TransportState) => void;
}

const TRANSPORT_OPTIONS: {
  key: PreferredTransport;
  labelKey: string;
  icon: typeof Car;
}[] = [
  { key: "car", labelKey: "onboarding.transportCar", icon: Car },
  { key: "train", labelKey: "onboarding.transportTrain", icon: Train },
  { key: "bus", labelKey: "onboarding.transportBus", icon: Bus },
  { key: "mixed", labelKey: "onboarding.transportMixed", icon: Split },
];

function formatDuration(minutes?: number) {
  if (!minutes) return "";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!hours) return `${mins}m`;
  if (!mins) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function makeSegments(
  preferredTransport: PreferredTransport,
  routeStops: RouteStop[],
  travelDates: TravelDates,
  locale: string,
  catalogById: Map<string, CatalogLocation>,
): TransportSegment[] {
  if (routeStops.length < 2) return [];

  const stops = routeStops.map((stop) => {
    const place = catalogById.get(stop.placeId);
    return {
      placeId: stop.placeId,
      label: place ? catalogDisplayName(place, locale) : catalogCleanName(stop.placeId),
    };
  });

  const pairs = stops.slice(0, -1).map((stop, idx) => ({
    from: stop,
    to: stops[idx + 1],
    idx,
  }));

  return pairs.map(({ from, to, idx }) => {
    const trainUrl = buildTransportSegmentActionUrl("train", from.label, to.label, travelDates, locale);
    const busUrl = buildTransportSegmentActionUrl("bus", from.label, to.label, travelDates, locale);
    const carUrl = buildTransportSegmentActionUrl("car", from.label, to.label, travelDates, locale);
    const taxiUrl = buildTransportSegmentActionUrl("taxi", from.label, to.label, travelDates, locale);

    if (preferredTransport === "train") {
      return {
        fromPlaceId: from.placeId,
        toPlaceId: to.placeId,
        fromLabel: from.label,
        toLabel: to.label,
        mode: "train",
        durationMinutes: idx === 0 ? 80 : 55,
        priceByn: idx === 0 ? 12 : 9,
        provider: "Belarusian Railway",
        actionType: "schedule",
        actionUrl: trainUrl,
      };
    }

    if (preferredTransport === "bus") {
      return {
        fromPlaceId: from.placeId,
        toPlaceId: to.placeId,
        fromLabel: from.label,
        toLabel: to.label,
        mode: "bus",
        durationMinutes: idx === 0 ? 90 : 60,
        priceByn: idx === 0 ? 10 : 8,
        provider: idx === 0 ? "Intercity bus" : "Minibus",
        actionType: "schedule",
        actionUrl: busUrl,
      };
    }

    if (preferredTransport === "mixed") {
      const mixedMode = idx % 2 === 0 ? "train" : "taxi";
      return {
        fromPlaceId: from.placeId,
        toPlaceId: to.placeId,
        fromLabel: from.label,
        toLabel: to.label,
        mode: mixedMode,
        durationMinutes: idx === 0 ? 70 : 45,
        priceByn: idx === 0 ? 14 : 30,
        provider: idx === 0 ? "Regional train" : "Kiwitaxi",
        actionType: idx === 0 ? "schedule" : "open-app",
        actionUrl: idx === 0 ? trainUrl : taxiUrl,
      };
    }

    return {
      fromPlaceId: from.placeId,
      toPlaceId: to.placeId,
      fromLabel: from.label,
      toLabel: to.label,
      mode: idx === 0 ? "car" : "taxi",
      durationMinutes: idx === 0 ? 60 : 45,
      priceByn: idx === 0 ? 15 : 30,
      provider: idx === 0 ? "Google Maps" : "Kiwitaxi",
      actionType: idx === 0 ? "open-app" : "open-app",
      actionUrl: idx === 0 ? carUrl : taxiUrl,
    };
  });
}

function transportActionLabel(actionType: TransportSegment["actionType"], t: TFunction) {
  if (actionType === "book") return t("onboarding.transportActionBook", "Book");
  if (actionType === "schedule") return t("onboarding.transportActionSchedule", "Open schedule");
  if (actionType === "open-app") return t("onboarding.transportActionOpenApp", "Open App");
  if (actionType === "help") return t("onboarding.transportActionHelp", "Available with our help");
  return t("onboarding.transportActionUnavailable", "Not available yet");
}

function bookingStatusLabel(actionType: TransportSegment["actionType"], t: TFunction) {
  if (actionType === "book") return t("onboarding.transportBookingAvailable", "Booking available");
  if (actionType === "schedule") return t("onboarding.transportScheduleAvailable", "Schedule available");
  if (actionType === "open-app") return t("onboarding.transportOpenExternal", "Use provider app");
  if (actionType === "help") return t("onboarding.transportHelpAvailable", "We can help arrange it");
  return t("onboarding.transportNotAvailable", "Not available yet");
}

export function TransportStep({
  transport,
  routeStops,
  travelDates,
  onTransportChange,
}: TransportStepProps) {
  const { t, i18n } = useTranslation();
  const [catalogById, setCatalogById] = useState<Map<string, CatalogLocation>>(
    () => new Map(),
  );

  useEffect(() => {
    const ids = routeStops.map((stop) => stop.placeId).filter(Boolean);
    if (ids.length === 0) return;

    let cancelled = false;
    void fetchCatalogLocationsByIds(ids).then((places) => {
      if (cancelled) return;
      setCatalogById((current) => {
        const next = new Map(current);
        for (const place of places) next.set(place.id, place);
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [routeStops]);

  const segments = useMemo(
    () => makeSegments(transport.preferredTransport, routeStops, travelDates, i18n.language, catalogById),
    [catalogById, transport.preferredTransport, routeStops, travelDates, i18n.language],
  );

  useEffect(() => {
    onTransportChange({
      preferredTransport: transport.preferredTransport,
      segments,
    });
  }, [segments, transport.preferredTransport, onTransportChange]);

  const totals = useMemo(() => {
    return segments.reduce(
      (acc, segment) => ({
        duration: acc.duration + (segment.durationMinutes ?? 0),
        price: acc.price + (segment.priceByn ?? 0),
      }),
      { duration: 0, price: 0 },
    );
  }, [segments]);

  const selectTransport = (preferredTransport: PreferredTransport) => {
    onTransportChange({
      preferredTransport,
      segments: makeSegments(preferredTransport, routeStops, travelDates, i18n.language, catalogById),
    });
  };

  const dateRangeLabel = useMemo(() => {
    const startDate = travelDates.departureDate ?? travelDates.startDate;
    const endDate = travelDates.returnDate ?? travelDates.endDate;
    if (!startDate || !endDate) return "";
    return `${t("onboarding.departureDate")}: ${startDate} · ${t("onboarding.endDate")}: ${endDate}`;
  }, [t, travelDates.departureDate, travelDates.endDate, travelDates.returnDate, travelDates.startDate]);

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <h1 className={styles.title}>{t("onboarding.transportTitle")}</h1>
        {dateRangeLabel && <p className={styles.dateRange}>{dateRangeLabel}</p>}
      </div>

      <div className={styles.transportGrid}>
        {TRANSPORT_OPTIONS.map((option) => {
          const Icon = option.icon;
          const active = transport.preferredTransport === option.key;
          return (
            <button
              key={option.key}
              type="button"
              className={`${styles.transportCard} ${active ? styles.transportCardActive : ""}`}
              onClick={() => selectTransport(option.key)}
              aria-pressed={active}
            >
              <Icon size={28} aria-hidden />
              <span>{t(option.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <section className={styles.recommendations}>
        <h2 className={styles.sectionTitle}>
          {t("onboarding.transportRecommended")}
        </h2>

        {segments.length > 0 ? (
          <div className={styles.segmentList}>
            {segments.map((segment, index) => (
              <article key={`${segment.fromPlaceId}-${segment.toPlaceId}-${index}`} className={styles.segmentCard}>
                <div className={styles.segmentMain}>
                  <span className={styles.segmentMode}>{t(`onboarding.transportMode${segment.mode}`, segment.mode)}</span>
                  <strong>{segment.fromLabel} {"->"} {segment.toLabel}</strong>
                  <small>{bookingStatusLabel(segment.actionType, t)}</small>
                </div>
                <a
                  className={styles.segmentAction}
                  href={segment.actionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${transportActionLabel(segment.actionType, t)}: ${segment.fromLabel} -> ${segment.toLabel}`}
                >
                  <ExternalLink size={14} aria-hidden />
                  {transportActionLabel(segment.actionType, t)}
                </a>
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.emptySegments}>
            <Route size={26} aria-hidden />
            <strong>{t("onboarding.transportNotAvailable", "Not available yet")}</strong>
            <span>{t("onboarding.transportNeedsRoute", "Add at least two route stops to see transport segments.")}</span>
          </div>
        )}
      </section>

      <section className={styles.totalsCard}>
        <div>
          <span className={styles.totalsLabel}>
            {t("onboarding.transportEstimatedTotals")}
          </span>
          <div className={styles.totalsValues}>
            <strong>{formatDuration(totals.duration)}</strong>
            <strong>
              ~{totals.price} {t("onboarding.transportByn")}
            </strong>
          </div>
        </div>
        <Route size={28} aria-hidden />
      </section>
    </div>
  );
}
