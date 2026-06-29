"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Clock, Banknote, MapPin } from "lucide-react";
import {
  catalogCategoryLabel,
  catalogDisplayName,
  fetchCatalogLocationsByIds,
} from "@/lib/catalogLocations";
import { resolveCatalogImageSrc } from "@/lib/catalogPhoto";
import type { CatalogLocation } from "@/types/tripLocationsCatalog";
import type { DepartureLocation } from "./onboardingTypes";
import { Button } from "@/components/ui/Button";
import styles from "./RoutePlaceModal.module.scss";

interface RoutePlaceModalProps {
  placeId: string | null;
  departure: DepartureLocation;
  isInRoute: boolean;
  onAddToRoute: (placeId: string) => void;
  onRemoveFromRoute: (placeId: string) => void;
  onClose: () => void;
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a[0] * Math.PI) / 180) *
      Math.cos((b[0] * Math.PI) / 180) *
      sinLon *
      sinLon;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function RoutePlaceModal({
  placeId,
  departure,
  isInRoute,
  onAddToRoute,
  onRemoveFromRoute,
  onClose,
}: RoutePlaceModalProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [place, setPlace] = useState<CatalogLocation | null>(null);

  useEffect(() => {
    if (!placeId) {
      setPlace(null);
      return;
    }

    let cancelled = false;
    void fetchCatalogLocationsByIds([placeId]).then((items) => {
      if (!cancelled) setPlace(items[0] ?? null);
    });

    return () => {
      cancelled = true;
    };
  }, [placeId]);

  const name = useMemo(
    () => (place ? catalogDisplayName(place, lang) : ""),
    [place, lang],
  );
  const description = place?.description ?? "";
  const categoryLabel = place ? catalogCategoryLabel(place) : "";
  const imageSrc = place ? resolveCatalogImageSrc(place) : "";
  const distanceKm = useMemo(() => {
    if (!place) return 0;
    const depLat = departure.lat ?? 53.9006;
    const depLng = departure.lng ?? 27.559;
    return Math.round(haversineKm([depLat, depLng], place.coordinates));
  }, [departure.lat, departure.lng, place]);

  const alesyaInsight = useMemo(() => {
    if (!place) return "";
    const key = place.sourceCategory || place.category;
    const insights: Record<string, string> = {
      castle: t("onboarding.insightCastle", { name }),
      palace: t("onboarding.insightPalace", { name }),
      church: t("onboarding.insightChurch", { name }),
      nature: t("onboarding.insightNature", { name }),
      museum: t("onboarding.insightMuseum", { name }),
      fortress: t("onboarding.insightFortress", { name }),
      industrial: t("onboarding.insightIndustrial", { name }),
      estate: t("onboarding.insightEstate", { name }),
      culture: t("onboarding.insightMuseum", { name }),
      food: t("onboarding.insightDefault", { name }),
      entertainment: t("onboarding.insightDefault", { name }),
    };
    return insights[key] ?? t("onboarding.insightDefault", { name });
  }, [name, place, t]);

  const handleAdd = useCallback(() => {
    if (placeId) {
      onAddToRoute(placeId);
      onClose();
    }
  }, [placeId, onAddToRoute, onClose]);

  const handleRemove = useCallback(() => {
    if (placeId) {
      onRemoveFromRoute(placeId);
      onClose();
    }
  }, [placeId, onRemoveFromRoute, onClose]);

  if (!place) return null;

  const fee =
    place.entryFee != null && place.entryFee > 0
      ? `${place.entryFee} BYN`
      : place.price && place.price !== "Уточнять"
        ? place.price
        : t("onboarding.notSpecified");

  const dist =
    distanceKm > 0
      ? t("onboarding.distanceFromDeparture", {
          km: distanceKm,
          city: departure.city || "Minsk",
        })
      : null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={t("onboarding.close")}
        >
          <X size={20} />
        </button>

        <div className={styles.modalBody}>
          <div className={styles.imageCol}>
            {imageSrc ? (
              <img
                src={imageSrc}
                alt={name}
                className={styles.placeImage}
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            ) : (
              <div className={styles.imageFallback} />
            )}
          </div>

          <div className={styles.detailsCol}>
            <span className={styles.categoryPill}>{categoryLabel}</span>
            <h2 className={styles.placeTitle}>{name}</h2>
            {description && (
              <p className={styles.placeDescription}>{description}</p>
            )}

            <div className={styles.statsGrid}>
              <div className={styles.statItem}>
                <Clock size={14} />
                <span className={styles.statLabel}>
                  {t("onboarding.duration")}
                </span>
                <span className={styles.statValue}>
                  {place.duration || t("onboarding.notSpecified")}
                </span>
              </div>
              <div className={styles.statItem}>
                <Banknote size={14} />
                <span className={styles.statLabel}>
                  {t("onboarding.price")}
                </span>
                <span className={styles.statValue}>{fee}</span>
              </div>
              {dist && (
                <div className={styles.statItem}>
                  <MapPin size={14} />
                  <span className={styles.statLabel}>
                    {t("onboarding.distance")}
                  </span>
                  <span className={styles.statValue}>{dist}</span>
                </div>
              )}
            </div>

            {alesyaInsight && (
              <div className={styles.insightCard}>
                <div className={styles.insightAvatar}>A</div>
                <div className={styles.insightContent}>
                  <span className={styles.insightLabel}>
                    {t("onboarding.alesyaInsight")}
                  </span>
                  <p className={styles.insightText}>{alesyaInsight}</p>
                </div>
              </div>
            )}

            <div className={styles.modalActions}>
              <Button
                variant="secondary"
                size="md"
                onClick={onClose}
              >
                {t("onboarding.cancel")}
              </Button>
              {isInRoute ? (
                <Button variant="primary" size="md" onClick={handleRemove}>
                  {t("onboarding.removeFromRoute")}
                </Button>
              ) : (
                <Button variant="primary" size="md" onClick={handleAdd}>
                  {t("onboarding.addToRoute")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
