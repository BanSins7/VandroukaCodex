"use client";

import { useTranslation } from "react-i18next";
import { User, Users } from "lucide-react";
import type { TripType } from "./onboardingTypes";
import styles from "./TripTypeStep.module.scss";

interface TripTypeStepProps {
  tripType: TripType | null;
  onSelectTripType: (type: TripType) => void;
}

export function TripTypeStep({
  tripType,
  onSelectTripType,
}: TripTypeStepProps) {
  const { t } = useTranslation();

  return (
    <div className={styles.root}>
      <h1 className={styles.title}>{t("onboarding.tripTypeTitle")}</h1>
      <p className={styles.subtitle}>{t("onboarding.tripTypeSubtitle")}</p>

      <div className={styles.cards}>
        <button
          type="button"
          className={`${styles.typeCard} ${tripType === "solo" ? styles.typeCardActive : ""}`}
          onClick={() => onSelectTripType("solo")}
          aria-pressed={tripType === "solo"}
        >
          <div className={styles.typeCardIcon}>
            <User size={28} />
          </div>
          <span className={styles.typeCardLabel}>{t("onboarding.soloTrip")}</span>
        </button>

        <button
          type="button"
          className={`${styles.typeCard} ${tripType === "friends" ? styles.typeCardActive : ""}`}
          onClick={() => onSelectTripType("friends")}
          aria-pressed={tripType === "friends"}
        >
          <div className={styles.typeCardIcon}>
            <Users size={28} />
          </div>
          <span className={styles.typeCardLabel}>{t("onboarding.tripWithFriends")}</span>
        </button>
      </div>
    </div>
  );
}
