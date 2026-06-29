"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "motion/react";
import { Banknote, Calendar, Clock, MapPin, Star, X } from "lucide-react";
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
  initialPlace?: CatalogLocation | null;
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

function isSpecificPrice(value?: string | null) {
  if (!value) return false;
  const normalized = value.toLowerCase();
  return !normalized.includes("уточ") && !normalized.includes("specif");
}

export function RoutePlaceModal({
  placeId,
  initialPlace = null,
  departure,
  isInRoute,
  onAddToRoute,
  onRemoveFromRoute,
  onClose,
}: RoutePlaceModalProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [place, setPlace] = useState<CatalogLocation | null>(initialPlace);

  useEffect(() => {
    if (!placeId) {
      setPlace(null);
      return;
    }

    if (initialPlace?.id === placeId) {
      setPlace(initialPlace);
    }

    let cancelled = false;
    void fetchCatalogLocationsByIds([placeId]).then((items) => {
      if (!cancelled) setPlace(items[0] ?? initialPlace ?? null);
    });

    return () => {
      cancelled = true;
    };
  }, [initialPlace, placeId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const name = useMemo(
    () => (place ? catalogDisplayName(place, lang) : ""),
    [place, lang],
  );

  const categoryLabel = place ? catalogCategoryLabel(place) : "";
  const imageSrc = place ? resolveCatalogImageSrc(place) : "";
  const distanceKm = useMemo(() => {
    if (!place) return 0;
    const depLat = departure.lat ?? 53.9006;
    const depLng = departure.lng ?? 27.559;
    return Math.round(haversineKm([depLat, depLng], place.coordinates));
  }, [departure.lat, departure.lng, place]);

  const fee =
    place?.entryFee != null && place.entryFee > 0
      ? `${place.entryFee} BYN`
      : isSpecificPrice(place?.price)
        ? place?.price
        : t("onboarding.notSpecified");

  const dist =
    place && distanceKm > 0
      ? t("onboarding.distanceFromDeparture", {
          km: distanceKm,
          city: departure.city || "Minsk",
        })
      : null;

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
    if (!placeId) return;
    onAddToRoute(placeId);
    onClose();
  }, [placeId, onAddToRoute, onClose]);

  const handleRemove = useCallback(() => {
    if (!placeId) return;
    onRemoveFromRoute(placeId);
    onClose();
  }, [placeId, onRemoveFromRoute, onClose]);

  return (
    <AnimatePresence>
      <motion.div
        className={styles.overlay}
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        <motion.div
          className={styles.modal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-place-title"
          onClick={(event) => event.stopPropagation()}
          initial={{ opacity: 0, y: 18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label={t("onboarding.close")}
          >
            <X size={20} />
          </button>

          {place ? (
            <>
              <div className={styles.imageWrap}>
                {imageSrc ? (
                  <img
                    src={imageSrc}
                    alt={name}
                    className={styles.placeImage}
                    loading="lazy"
                    onError={(event) => {
                      (event.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                ) : (
                  <div className={styles.imageFallback}>
                    <MapPin size={34} />
                  </div>
                )}
                <span className={styles.categoryPill}>{categoryLabel}</span>
              </div>

              <div className={styles.detailsCol}>
                <h2 id="onboarding-place-title" className={styles.placeTitle}>
                  {name}
                </h2>

                <div className={styles.metaRow}>
                  {place.city && (
                    <span className={styles.metaItem}>
                      <MapPin size={13} />
                      {place.city}
                    </span>
                  )}
                  <span className={styles.metaItem}>
                    <Star size={13} />
                    {place.rating.toFixed(1)}
                  </span>
                  {place.duration && (
                    <span className={styles.metaItem}>
                      <Clock size={13} />
                      {place.duration}
                    </span>
                  )}
                </div>

                {place.description && (
                  <p className={styles.placeDescription}>{place.description}</p>
                )}

                <div className={styles.statsGrid}>
                  <div className={styles.statItem}>
                    <Clock size={15} />
                    <span className={styles.statLabel}>{t("onboarding.duration")}</span>
                    <span className={styles.statValue}>
                      {place.duration || t("onboarding.notSpecified")}
                    </span>
                  </div>
                  <div className={styles.statItem}>
                    <Banknote size={15} />
                    <span className={styles.statLabel}>{t("onboarding.price")}</span>
                    <span className={styles.statValue}>{fee}</span>
                  </div>
                  {place.bestSeason && (
                    <div className={styles.statItem}>
                      <Calendar size={15} />
                      <span className={styles.statLabel}>
                        {t("onboarding.bestSeason", "Best season")}
                      </span>
                      <span className={styles.statValue}>{place.bestSeason}</span>
                    </div>
                  )}
                  {dist && (
                    <div className={styles.statItem}>
                      <MapPin size={15} />
                      <span className={styles.statLabel}>{t("onboarding.distance")}</span>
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
                  <Button variant="secondary" size="md" onClick={onClose}>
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
            </>
          ) : (
            <div className={styles.loadingBody}>
              <div className={styles.loadingImage} />
              <div className={styles.loadingLines}>
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
