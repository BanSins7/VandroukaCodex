"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { User, Users, Sparkles, Loader2 } from "lucide-react";
import type { TripType } from "./onboardingTypes";
import styles from "./TripTypeStep.module.scss";
import { Button, Input } from "@/components/ui";

interface TripTypeStepProps {
  tripType: TripType | null;
  onSelectTripType: (type: TripType) => void;
  onQuickStart?: (phrase: string) => Promise<void>;
}

export function TripTypeStep({
  tripType,
  onSelectTripType,
  onQuickStart,
}: TripTypeStepProps) {
  const { t } = useTranslation();
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickPhrase, setQuickPhrase] = useState("");
  const [quickLoading, setQuickLoading] = useState(false);

  async function handleQuickStart() {
    const phrase = quickPhrase.trim();
    if (!phrase || !onQuickStart) return;
    setQuickLoading(true);
    try {
      await onQuickStart(phrase);
    } finally {
      setQuickLoading(false);
      setQuickOpen(false);
      setQuickPhrase("");
    }
  }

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

      {onQuickStart && (
        <div className={styles.quickSection}>
          {!quickOpen ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Sparkles size={14} />}
              onClick={() => setQuickOpen(true)}
            >
              {t("onboarding.quickPlan")}
            </Button>
          ) : (
            <div className={styles.quickInput}>
              <Input
                placeholder={t("onboarding.quickPlanPlaceholder")}
                value={quickPhrase}
                onChange={(e) => setQuickPhrase(e.target.value.slice(0, 200))}
                onKeyDown={(e) => { if (e.key === "Enter") void handleQuickStart(); }}
              />
              <div className={styles.quickActions}>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => void handleQuickStart()}
                  disabled={!quickPhrase.trim() || quickLoading}
                  rightIcon={quickLoading ? <Loader2 size={14} className={styles.spin} /> : <Sparkles size={14} />}
                >
                  {quickLoading ? t("common.generating") : t("common.send")}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => { setQuickOpen(false); setQuickPhrase(""); }}>
                  {t("common.cancel")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
