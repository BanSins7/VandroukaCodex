"use client";

import { useMemo, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Loader2,
  MapPin,
  Route,
  Users,
} from "lucide-react";
import { getAttractionById } from "@/constants/attractions";
import type { OnboardingState } from "./onboardingTypes";
import styles from "./TripSummaryStep.module.scss";

interface TripSummaryStepProps {
  state: OnboardingState;
  onOpenPlanner: () => void;
  isOpeningPlanner?: boolean;
  completionError?: string | null;
}

function formatDateRange(departureDate: string | null, returnDate: string | null) {
  if (!departureDate && !returnDate) return "";
  if (!returnDate) return departureDate ?? "";
  if (!departureDate) return returnDate;
  return `${departureDate} - ${returnDate}`;
}

function getTripDays(departureDate: string | null, returnDate: string | null) {
  if (!departureDate || !returnDate) return null;
  const start = new Date(`${departureDate}T00:00:00`);
  const end = new Date(`${returnDate}T00:00:00`);
  const diff = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (diff < 0) return null;
  return {
    days: diff + 1,
    nights: diff,
  };
}

function getLoadingSteps(t: (key: string) => string): string[] {
  return [
    t("onboarding.loadingSaving"),
    t("onboarding.loadingRoute"),
    t("onboarding.loadingBudget"),
    t("onboarding.loadingSync"),
    t("onboarding.loadingRedirect"),
  ];
}

export function TripSummaryStep({
  state,
  onOpenPlanner,
  isOpeningPlanner = false,
  completionError = null,
}: TripSummaryStepProps) {
  const { t, i18n } = useTranslation();
  const [loadingStep, setLoadingStep] = useState(0);
  const loadingSteps = useMemo(() => getLoadingSteps(t), [t]);

  // Cycle through loading steps when opening
  useEffect(() => {
    if (!isOpeningPlanner) {
      setLoadingStep(0);
      return;
    }
    const timer = window.setInterval(() => {
      setLoadingStep((prev) => {
        const next = prev + 1;
        return next >= loadingSteps.length ? loadingSteps.length - 1 : next;
      });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isOpeningPlanner, loadingSteps.length]);

  const routePlaces = useMemo(() => {
    const stops = state.routePlanning.selectedRouteStops
      .map((stop) => getAttractionById(stop.placeId))
      .filter(Boolean);

    if (stops.length === 0) {
      return [t("onboarding.summaryDestinationFallback")];
    }

    return stops
      .map((place) =>
        i18n.language === "en"
          ? place?.nameEn || place?.name
          : place?.name,
      )
      .filter(Boolean) as string[];
  }, [state.routePlanning.selectedRouteStops, i18n.language, t]);

  const tripDays = getTripDays(
    state.travelDates.departureDate,
    state.travelDates.returnDate,
  );
  const participants =
    state.tripType === "friends"
      ? Math.max(state.selectedFriends.length + 1, 2)
      : 1;

  return (
    <div className={styles.root}>
      <div className={styles.checkWrap}>
        {isOpeningPlanner ? (
          <div className={styles.spinnerCircle}>
            <Loader2 size={30} className={styles.spin} />
          </div>
        ) : (
          <div className={styles.checkCircle}>
            <Check size={30} />
          </div>
        )}
      </div>

      <div className={styles.heroText}>
        <h1>
          {isOpeningPlanner
            ? t("onboarding.summaryLoadingTitle")
            : t("onboarding.summaryTitle")}
        </h1>
        <p>
          {isOpeningPlanner
            ? t("onboarding.summaryLoadingSubtitle")
            : t("onboarding.summarySubtitle")}
        </p>
      </div>

      {isOpeningPlanner && (
        <div className={styles.loadingProgress}>
          <div className={styles.loadingDots} aria-hidden>
            {loadingSteps.map((step, index) => (
              <div
                key={step}
                className={`${styles.loadingDot} ${
                  index <= loadingStep ? styles.loadingDotActive : ""
                }`}
              />
            ))}
          </div>
          <div className={styles.loadingSteps}>
            {loadingSteps.map((step, index) => (
              <span
                key={step}
                className={`${styles.loadingStepText} ${
                  index === loadingStep
                    ? styles.loadingStepCurrent
                    : index < loadingStep
                      ? styles.loadingStepDone
                      : ""
                }`}
              >
                {index <= loadingStep && (
                  <span className={styles.loadingStepCheck}>
                    {index < loadingStep ? "✓ " : ""}
                  </span>
                )}
                {step}
              </span>
            ))}
          </div>
        </div>
      )}

      {!isOpeningPlanner && (
        <>
          <section className={styles.detailsCard}>
            <div className={styles.cardHeader}>
              <div className={styles.headerIcon}>
                <Route size={20} />
              </div>
              <div>
                <h2>{t("onboarding.summaryDetailsTitle")}</h2>
                <p>{t("onboarding.summaryDetailsSubtitle")}</p>
              </div>
            </div>

            <div className={styles.detailList}>
              <div className={styles.detailRow}>
                <MapPin size={18} />
                <div>
                  <span>{t("onboarding.summaryDestination")}</span>
                  <ul className={styles.routeList}>
                    {routePlaces.map((place, idx) => (
                      <li key={`${place}-${idx}`}>{place}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className={styles.detailRow}>
                <CalendarDays size={18} />
                <div>
                  <span>{t("onboarding.summaryDates")}</span>
                  <strong>
                    {formatDateRange(
                      state.travelDates.departureDate,
                      state.travelDates.returnDate,
                    ) || t("onboarding.notSpecified")}
                  </strong>
                  {tripDays && (
                    <small>
                      {t("onboarding.summaryDuration", {
                        days: tripDays.days,
                        nights: tripDays.nights,
                      })}
                    </small>
                  )}
                </div>
              </div>
              <div className={styles.detailRow}>
                <Users size={18} />
                <div>
                  <span>{t("onboarding.summaryParticipants")}</span>
                  <strong>
                    {t("onboarding.summaryAdults", { count: participants })}
                  </strong>
                </div>
              </div>
            </div>
          </section>

          <button
            type="button"
            className={styles.cta}
            onClick={onOpenPlanner}
            disabled={isOpeningPlanner}
            aria-busy={isOpeningPlanner}
          >
            {t("onboarding.summaryOpenPlanner")}
            <ArrowRight size={18} />
          </button>
        </>
      )}

      {completionError && (
        <p className={styles.error} role="alert">
          {completionError}
        </p>
      )}
    </div>
  );
}
