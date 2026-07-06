"use client";

import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import {
  catalogCleanName,
  catalogDisplayName,
} from "@/lib/catalogLocations";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { DepartureLocation, RouteStop } from "@/onboarding/onboardingTypes";
import styles from "./TransportDestinationsPanel.module.scss";

// ── types ─────────────────────────────────────────────────────────────────

export interface TransportDestinationsPanelProps {
  departureLocation: DepartureLocation;
  routeStops: RouteStop[];
  catalogById: Map<string, CatalogLocation>;
  locale: string;
}

// ── helpers ───────────────────────────────────────────────────────────────

function departureLabel(location: DepartureLocation): string {
  return (
    location.city?.trim() ||
    location.label?.split(",")[0]?.trim() ||
    "Minsk"
  );
}

// ── component ────────────────────────────────────────────────────────────

export function TransportDestinationsPanel({
  departureLocation,
  routeStops,
  catalogById,
  locale,
}: TransportDestinationsPanelProps) {
  const { t } = useTranslation();

  const foodHint = locale === "en"
    ? "Add food stop here"
    : "Добавить место для еды";

  const lodgingHint = locale === "en"
    ? "Add lodging near"
    : "Добавить ночлег рядом";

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

                {/* + Food suggestion */}
                <div className={`${styles.suggestRow} ${styles.suggestFood}`}>
                  <Plus size={13} className={styles.suggestIcon} aria-hidden />
                  <span className={styles.suggestLabel}>{foodHint}</span>
                </div>

                {/* + Lodging suggestion */}
                <div className={`${styles.suggestRow} ${styles.suggestStay}`}>
                  <Plus size={13} className={styles.suggestIcon} aria-hidden />
                  <span className={styles.suggestLabel}>{lodgingHint}</span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.empty}>
          <span>{t("onboarding.transportNeedsRoute", "Switch to route planner to add something")}</span>
        </div>
      )}

      {routeStops.length > 0 ? (
        <p className={styles.suggestFooter}>
          {t("onboarding.transportMapSuggestHint", "Alesya will finalize the route.")}
        </p>
      ) : null}
    </div>
  );
}
