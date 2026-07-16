"use client";

import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Bus, Car, Clock, ExternalLink, Train } from "lucide-react";
import {
  catalogCleanName,
  catalogDisplayName,
} from "@/lib/catalogLocations";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { DepartureLocation, RouteStop, TransportSegment } from "@/onboarding/onboardingTypes";
import styles from "./TransportDestinationsPanel.module.scss";

// ── types ─────────────────────────────────────────────────────────────────

export interface TransportDestinationsPanelProps {
  departureLocation: DepartureLocation;
  routeStops: RouteStop[];
  catalogById: Map<string, CatalogLocation>;
  locale: string;
  segments?: TransportSegment[];
  onSegmentClick?: (segment: TransportSegment) => void;
}

// ── helpers ───────────────────────────────────────────────────────────────

function departureLabel(location: DepartureLocation): string {
  return (
    location.city?.trim() ||
    location.label?.split(",")[0]?.trim() ||
    "Minsk"
  );
}

function segmentTime(segment: TransportSegment): string | null {
  const option = segment.scheduleOptions?.[0];
  const departure = option?.departureTime?.slice(11, 16);
  const arrival = option?.arrivalTime?.slice(11, 16);
  if (departure && arrival) return `${departure} -> ${arrival}`;
  return null;
}

function segmentMeta(segment: TransportSegment, minutesLabel: string, currencyLabel: string): string[] {
  const parts: string[] = [];
  const time = segmentTime(segment);
  if (time) parts.push(time);
  if (segment.durationMinutes) parts.push(`${segment.durationMinutes} ${minutesLabel}`);
  if (segment.priceByn != null) parts.push(`~${segment.priceByn} ${currencyLabel}`);
  return parts;
}

function providerLabel(segment: TransportSegment): string {
  if (segment.actionProvider === "yandex-rasp") return "Yandex Rasp";
  if (segment.actionProvider === "yandex-maps") return "Yandex Maps";
  if (segment.actionProvider === "yandex-travel") return "Yandex Travel";
  if (segment.actionProvider === "google-maps") return "Google Maps";
  return segment.provider ?? "";
}

function SegmentIcon({ mode }: { mode: TransportSegment["mode"] }) {
  if (mode === "train" || mode === "suburban") return <Train size={15} aria-hidden />;
  if (mode === "bus" || mode === "mixed") return <Bus size={15} aria-hidden />;
  return <Car size={15} aria-hidden />;
}

// ── component ────────────────────────────────────────────────────────────

export function TransportDestinationsPanel({
  departureLocation,
  routeStops,
  catalogById,
  locale,
  segments = [],
  onSegmentClick,
}: TransportDestinationsPanelProps) {
  const { t } = useTranslation();

  const getPlace = useCallback(
    (placeId: string): CatalogLocation | null =>
      catalogById.get(placeId) ?? null,
    [catalogById],
  );

  const getName = useCallback(
    (place: CatalogLocation | null, stop: RouteStop): string =>
      place
        ? catalogDisplayName(place, locale)
        : stop.title || catalogCleanName(stop.placeId),
    [locale],
  );

  return (
    <div className={styles.root}>
      {/* Departure origin */}
      <div className={styles.originRow}>
        <div className={styles.originDot} />
        <span className={styles.originLabel}>
          {departureLabel(departureLocation)}
        </span>
        <span className={styles.originTag}>{t("onboarding.start")}</span>
      </div>

      {routeStops.length > 0 ? (
        <ul className={styles.stopList}>
          {routeStops.map((stop) => {
            const place = getPlace(stop.placeId);
            const name = getName(place, stop);

            return (
              <li key={stop.placeId} className={styles.stopItem}>
                <article className={styles.stopCard}>
                  <div className={styles.stopLeft}>
                    <span className={styles.stopIndex}>{stop.order + 1}</span>
                  </div>
                  <div className={styles.stopInfo}>
                    <span className={styles.stopName}>{name}</span>
                    {place?.duration || stop.duration ? (
                      <span className={styles.stopMeta}>
                        {place?.duration || stop.duration}
                      </span>
                    ) : null}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.empty}>
          <span>{t("onboarding.transportNeedsRoute")}</span>
        </div>
      )}

      {segments.length > 0 && (
        <div className={styles.segmentList} aria-label={t("onboarding.transportEstimatedTotals")}>
          {segments.map((segment, index) => {
            const meta = segmentMeta(segment, t("map.minutesShort"), t("onboarding.transportByn"));
            const provider = providerLabel(segment);
            const title = segment.displayTitle || `${segment.fromTitle || segment.fromLabel} -> ${segment.toTitle || segment.toLabel}`;
            const unavailable = segment.scheduleUnavailable || segment.actionType === "schedule-unavailable";
            return (
              <button
                key={`${segment.fromPlaceId ?? index}-${segment.toPlaceId ?? index}-${segment.mode}`}
                type="button"
                className={`${styles.segmentCard} ${unavailable ? styles.segmentCardWarning : ""}`}
                onClick={() => onSegmentClick?.(segment)}
              >
                <span className={styles.segmentIcon}>
                  <SegmentIcon mode={segment.mode} />
                </span>
                <span className={styles.segmentBody}>
                  <span className={styles.segmentTitle}>{title}</span>
                  <span className={styles.segmentSubtitle}>
                    {segment.displaySubtitleKey ? t(segment.displaySubtitleKey, {
                      city: segment.fromCity || segment.toCity || "",
                      fromCity: segment.fromCity || "",
                      toCity: segment.toCity || "",
                      fromHub: segment.fromBusHubTitle || "",
                      toHub: segment.toBusHubTitle || "",
                    }) : provider}
                  </span>
                  {meta.length > 0 ? (
                    <span className={styles.segmentMeta}>
                      <Clock size={12} aria-hidden />
                      {meta.join(" · ")}
                    </span>
                  ) : null}
                  {segment.actionReasonKey ? (
                    <span className={styles.segmentReason}>{t(segment.actionReasonKey)}</span>
                  ) : null}
                </span>
                <span className={styles.segmentSource}>
                  {provider || segment.mode}
                  <ExternalLink size={12} aria-hidden />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
