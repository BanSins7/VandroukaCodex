"use client";

import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { X, Clock, Banknote, MapPin } from "lucide-react";
import { getAttractionById, type Attraction } from "@/constants/attractions";
import {
  getAttractionDisplayName,
  getAttractionDisplayDescription,
  computeDistanceFromDeparture,
  mapAttractionCategoryToLabel,
} from "./routeGenerator";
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

  const attraction = useMemo<Attraction | null>(
    () => (placeId ? getAttractionById(placeId) ?? null : null),
    [placeId],
  );

  const name = useMemo(
    () => (attraction ? getAttractionDisplayName(attraction, lang) : ""),
    [attraction, lang],
  );
  const description = useMemo(
    () => (attraction ? getAttractionDisplayDescription(attraction, lang) : ""),
    [attraction, lang],
  );
  const categoryLabel = useMemo(
    () => (attraction ? mapAttractionCategoryToLabel(attraction.category) : ""),
    [attraction],
  );
  const distanceKm = useMemo(
    () => (attraction ? computeDistanceFromDeparture(attraction, departure) : 0),
    [attraction, departure],
  );

  const alesyaInsight = useMemo(() => {
    if (!attraction) return "";
    const insights: Record<string, string> = {
      castle: t("onboarding.insightCastle", { name }),
      palace: t("onboarding.insightPalace", { name }),
      church: t("onboarding.insightChurch", { name }),
      nature: t("onboarding.insightNature", { name }),
      museum: t("onboarding.insightMuseum", { name }),
      fortress: t("onboarding.insightFortress", { name }),
      industrial: t("onboarding.insightIndustrial", { name }),
      estate: t("onboarding.insightEstate", { name }),
    };
    return insights[attraction.category] ?? t("onboarding.insightDefault", { name });
  }, [attraction, name, t]);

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

  if (!attraction) return null;

  const fee =
    attraction.entryFee != null && attraction.entryFee > 0
      ? `${attraction.entryFee} BYN`
      : attraction.entryFee === 0
        ? t("onboarding.free")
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
            {attraction.image ? (
              <img
                src={attraction.image}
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
                  {attraction.estimatedTime || t("onboarding.notSpecified")}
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
