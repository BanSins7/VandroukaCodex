"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bus,
  Car,
  Clock3,
  Route,
  Split,
  Train,
  WalletCards,
} from "lucide-react";
import { getAttractionById } from "@/constants/attractions";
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

const FALLBACK_STOPS = [
  { placeId: "minsk", label: "Minsk" },
  { placeId: "mir-castle", label: "Mir" },
  { placeId: "nesvizh-palace", label: "Nesvizh" },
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
): TransportSegment[] {
  const stops = routeStops.length >= 2
    ? routeStops.map((stop) => {
        const attraction = getAttractionById(stop.placeId);
        return {
          placeId: stop.placeId,
          label: attraction
            ? locale === "en"
              ? attraction.nameEn || attraction.name
              : attraction.name
            : stop.placeId,
        };
      })
    : FALLBACK_STOPS;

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
        actionType: "placeholder",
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
        actionType: idx === 0 ? "placeholder" : "open-app",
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
      actionType: idx === 0 ? "book" : "open-app",
    };
  });
}

function getSegmentIcon(mode: TransportSegment["mode"]) {
  if (mode === "train") return Train;
  if (mode === "bus") return Bus;
  if (mode === "mixed") return Split;
  return Car;
}

function getActionLabelKey(actionType: TransportSegment["actionType"]) {
  if (actionType === "book") return "onboarding.transportBook";
  if (actionType === "open-app") return "onboarding.transportOpenApp";
  if (actionType === "help") return "onboarding.transportAvailableHelp";
  return "onboarding.transportNotAvailable";
}

export function TransportStep({
  transport,
  routeStops,
  onTransportChange,
}: TransportStepProps) {
  const { t, i18n } = useTranslation();
  const [routeOpen, setRouteOpen] = useState(false);

  const segments = useMemo(
    () => makeSegments(transport.preferredTransport, routeStops, i18n.language),
    [transport.preferredTransport, routeStops, i18n.language],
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

  const routeStart = segments[0]?.fromLabel ?? FALLBACK_STOPS[0].label;
  const routeEnd = segments.at(-1)?.toLabel ?? FALLBACK_STOPS.at(-1)?.label ?? routeStart;
  const hasMiddleStops = segments.length > 1;

  const selectTransport = (preferredTransport: PreferredTransport) => {
    onTransportChange({
      preferredTransport,
      segments: makeSegments(preferredTransport, routeStops, i18n.language),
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
                <div className={styles.routePoint}>
                  <span className={styles.routeDot} aria-hidden />
                  <strong>{routeStart}</strong>
                </div>
                {hasMiddleStops && (
                  <div className={styles.routeMiddle}>
                    <span className={styles.routeLine} aria-hidden />
                    <div className={styles.routeMiddleContent}>
                      <button
                        type="button"
                        className={`${styles.ellipsisButton} ${routeOpen ? styles.ellipsisButtonActive : ""}`}
                        onClick={() => setRouteOpen((open) => !open)}
                        aria-expanded={routeOpen}
                      >
                        {routeOpen ? t("onboarding.transportHideRoute") : t("onboarding.transportExpandRoute")}
                      </button>
                      {routeOpen && (
                        <div className={styles.segmentList}>
                          {segments.map((segment, idx) => {
                            const Icon = getSegmentIcon(segment.mode);
                            const actionKey = getActionLabelKey(segment.actionType);
                            return (
                              <div
                                key={`${segment.fromPlaceId}-${segment.toPlaceId}-${idx}`}
                                className={styles.segmentRow}
                              >
                                <div className={styles.segmentIcon}>
                                  <Icon size={17} aria-hidden />
                                </div>
                                <div className={styles.segmentBody}>
                                  <h3 className={styles.segmentTitle}>
                                    {segment.fromLabel} <span>-&gt;</span> {segment.toLabel}
                                  </h3>
                                  <div className={styles.segmentMeta}>
                                    {segment.durationMinutes && (
                                      <span>
                                        <Clock3 size={12} aria-hidden />
                                        {formatDuration(segment.durationMinutes)}
                                      </span>
                                    )}
                                    {segment.provider && <span>{segment.provider}</span>}
                                    {segment.priceByn != null && (
                                      <span>
                                        <WalletCards size={12} aria-hidden />
                                        {segment.priceByn} {t("onboarding.transportByn")}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className={styles.actionButton}
                                  disabled={segment.actionType === "help" || segment.actionType === "placeholder"}
                                  title={t("onboarding.transportPlaceholderNote")}
                                >
                                  {t(actionKey)}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <span className={styles.routeLine} aria-hidden />
                  </div>
                )}
                <div className={styles.routePoint}>
                  <span className={styles.routeDot} aria-hidden />
                  <strong>{routeEnd}</strong>
                </div>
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
