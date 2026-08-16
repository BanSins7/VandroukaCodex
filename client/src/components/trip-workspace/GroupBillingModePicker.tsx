"use client";

import { useEffect, useState } from "react";
import { Users, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "@/lib/apiClient";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import type { BillingMode } from "@/types/billing";
import styles from "./GroupBillingModePicker.module.scss";

type SelectableBillingMode = Exclude<BillingMode, "unselected">;

export function GroupBillingModePicker({ tripId, disabled = false }: { tripId: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const loadTripAccess = useSubscriptionStore((state) => state.loadTripAccess);
  const cachedAccess = useSubscriptionStore((state) => state.tripAccess[tripId]);
  const [mode, setMode] = useState<SelectableBillingMode>("individual");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (cachedAccess?.billingMode === "organizer" || cachedAccess?.billingMode === "individual") {
      setMode(cachedAccess.billingMode);
      return;
    }
    void loadTripAccess(tripId).then((access) => {
      if (access.billingMode === "organizer" || access.billingMode === "individual") setMode(access.billingMode);
    }).catch(() => undefined);
  }, [cachedAccess?.billingMode, loadTripAccess, tripId]);

  const changeMode = async (nextMode: SelectableBillingMode) => {
    if (nextMode === mode || saving || disabled) return;
    setSaving(true);
    setError("");
    try {
      await api.patch(`/billing/trips/${encodeURIComponent(tripId)}/mode`, { mode: nextMode });
      setMode(nextMode);
      await loadTripAccess(tripId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.root}>
      <div className={styles.title}>{t("billing.invitePaymentTitle")}</div>
      <div className={styles.options}>
        <button
          type="button"
          className={mode === "organizer" ? styles.active : styles.option}
          onClick={() => void changeMode("organizer")}
          disabled={disabled || saving}
        >
          <Users size={17} />
          <span>{t("billing.invitePaymentOrganizer")}</span>
        </button>
        <button
          type="button"
          className={mode === "individual" ? styles.active : styles.option}
          onClick={() => void changeMode("individual")}
          disabled={disabled || saving}
        >
          <UserRound size={17} />
          <span>{t("billing.invitePaymentIndividual")}</span>
        </button>
      </div>
      <p className={styles.hint}>
        {mode === "organizer" ? t("billing.invitePaymentOrganizerHint") : t("billing.invitePaymentIndividualHint")}
      </p>
      {error && <p className={styles.error}>{error}</p>}
    </div>
  );
}
