"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  Bus,
  Car,
  Clock3,
  ExternalLink,
  Route,
  Split,
  Train,
  WalletCards,
} from "lucide-react";
import { catalogDisplayName, fetchCatalogLocationsByIds } from "@/lib/catalogLocations";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type {
  PreferredTransport,
  RouteStop,
  TransportSegment,
  TransportState,
} from "./onboardingTypes";
import styles from "./TransportStep.module.scss";

interface TransportStepProps {
  transport: TransportState;
  routeStops: RouteStop[];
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
  locale: string,
  catalogById: Map<string, CatalogLocation>,
): TransportSegment[] {
  if (routeStops.length < 2) return [];

  const stops = routeStops.map((stop) => {
        const place = catalogById.get(stop.placeId);
        return {
          placeId: stop.placeId,
          label: place ? catalogDisplayName(place, locale) : stop.placeId,
        };
      });

  const pairs = stops.slice(0, -1).map((stop, idx) => ({
    from: stop,
    to: stops[idx + 1],
    idx,
  }));

  return pairs.map(({ from, to, idx }) => {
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
        actionType: "help",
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
        provider: idx === 0 ? "Regional train" : "Yandex Taxi",
        actionType: idx === 0 ? "schedule" : "open-app",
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
      provider: idx === 0 ? undefined : "Yandex Taxi",
      actionType: idx === 0 ? "help" : "open-app",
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
    () => makeSegments(transport.preferredTransport, routeStops, i18n.language, catalogById),
    [catalogById, transport.preferredTransport, routeStops, i18n.language],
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

  const routeStart = segments[0]?.fromLabel ?? routeStops[0]?.placeId ?? "";
  const routePoints = useMemo(
    () => {
      if (!routeStart) return [];
      return [
        {
          key: segments[0]?.fromPlaceId ?? "route-start",
          label: routeStart,
          segment: null,
        },
        ...segments.map((segment, idx) => ({
          key: `${segment.toPlaceId ?? segment.toLabel}-${idx}`,
          label: segment.toLabel,
          segment,
        })),
      ];
    },
    [routeStart, segments],
  );

  const selectTransport = (preferredTransport: PreferredTransport) => {
    onTransportChange({
      preferredTransport,
      segments: makeSegments(preferredTransport, routeStops, i18n.language, catalogById),
    });
  };

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>{t("onboarding.transportTitle")}</h1>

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

        <article className={styles.routeCard}>
          <div className={styles.routeMain}>
            <div className={styles.routeIcon}>
              <Route size={22} aria-hidden />
            </div>
            <div className={styles.routeBody}>
              <div className={styles.routePath}>
                {routePoints.map((point) => {
                  const segment = point.segment;
                  return (
                    <div
                      key={point.key}
                      className={styles.routePoint}
                    >
                      <span className={styles.routeDot} aria-hidden />
                      <div className={styles.routePointBody}>
                        <strong className={styles.routePointLine}>
                          <span>{point.label}</span>
                          {segment && (
                            <>
                              {segment.durationMinutes && (
                                <span className={styles.routePointDetail}>
                                  <span aria-hidden>{" · "}</span>
                                  {formatDuration(segment.durationMinutes)}
                                </span>
                              )}
                              {segment.priceByn != null && (
                                <span className={styles.routePointDetail}>
                                  <span aria-hidden>{" · "}</span>
                                  {segment.priceByn} {t("onboarding.transportByn")}
                                </span>
                              )}
                            </>
                          )}
                        </strong>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className={styles.routeMeta}>
                <span>
                  <Clock3 size={13} aria-hidden />
                  {formatDuration(totals.duration)}
                </span>
                <span>
                  <WalletCards size={13} aria-hidden />
                  ~{totals.price} {t("onboarding.transportByn")}
                </span>
              </div>
            </div>
          </div>
        </article>

        {segments.length > 0 ? (
          <div className={styles.segmentList}>
            {segments.map((segment, index) => (
              <article key={`${segment.fromPlaceId}-${segment.toPlaceId}-${index}`} className={styles.segmentCard}>
                <div className={styles.segmentMain}>
                  <span className={styles.segmentMode}>{t(`onboarding.transportMode${segment.mode}`, segment.mode)}</span>
                  <strong>{segment.fromLabel} {"->"} {segment.toLabel}</strong>
                  <small>{bookingStatusLabel(segment.actionType, t)}</small>
                </div>
                <button type="button" className={styles.segmentAction}>
                  <ExternalLink size={14} aria-hidden />
                  {transportActionLabel(segment.actionType, t)}
                </button>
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
