"use client";

import { AlertTriangle, ArrowLeft, CheckCircle2, LoaderCircle, MapPinned, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "@/lib/apiClient";
import { clearGuestPlannerDrafts, loadGuestImportDraft, type StoredGuestImport } from "@/lib/guestPlanner";
import { isSupportedLocale, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import styles from "./GuestPlannerImportClient.module.scss";

type ImportStatus = "loading" | "ready" | "importing" | "invalid" | "error" | "success";

export function GuestPlannerImportClient() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const [draft, setDraft] = useState<StoredGuestImport | null>(null);
  const [status, setStatus] = useState<ImportStatus>("loading");
  const [message, setMessage] = useState("");
  const localeCode = i18n.language.slice(0, 2);
  const locale = isSupportedLocale(localeCode) ? localeCode : "ru";

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    if (!isHydrated) return;
    const stored = loadGuestImportDraft();
    setDraft(stored);
    setStatus(stored ? "ready" : "invalid");
  }, [isHydrated]);

  async function confirmImport() {
    if (!draft || !isAuthenticated || isGuest) return;
    setStatus("importing");
    setMessage("");
    try {
      const result = await api.post<{ tripId: string; created: boolean }>("/guest-planner/import", { token: draft.token, confirm: true }, { timeoutMs: 25_000 });
      clearGuestPlannerDrafts();
      await useTripsStore.getState().fetchTrips();
      setStatus("success");
      router.replace(withLocale(`/dashboard/trip/${result.tripId}/route`, locale));
    } catch (error) {
      const code = error instanceof ApiError ? error.message : "GUEST_PLANNER_FAILED";
      if (error instanceof ApiError && [400, 410].includes(error.status)) {
        clearGuestPlannerDrafts();
        setDraft(null);
        setStatus("invalid");
      } else {
        setStatus("error");
      }
      setMessage(t(`guestPlanner.apiErrors.${code}`, { defaultValue: t("guestPlanner.import.error") }));
    }
  }

  function cancelImport() {
    clearGuestPlannerDrafts();
    router.replace(withLocale("/planner", locale));
  }

  function continueAuth() {
    const returnPath = withLocale("/planner/import", locale);
    router.push(`${withLocale("/auth", locale)}?redirect=${encodeURIComponent(returnPath)}`);
  }

  if (!isHydrated || status === "loading") {
    return <div className={styles.state} role="status"><LoaderCircle className={styles.spinner} /><p>{t("guestPlanner.import.loading")}</p></div>;
  }

  if (!draft || status === "invalid") {
    return <div className={styles.state}><AlertTriangle /><h1>{t("guestPlanner.import.invalidTitle")}</h1><p>{message || t("guestPlanner.import.invalidText")}</p><button type="button" onClick={cancelImport}><ArrowLeft size={17} />{t("guestPlanner.import.back")}</button></div>;
  }

  return (
    <section className={styles.page} aria-labelledby="guest-import-title">
      <div className={styles.card}>
        <p className={styles.eyebrow}><ShieldCheck size={16} />{t("guestPlanner.import.eyebrow")}</p>
        <h1 id="guest-import-title">{t("guestPlanner.import.title")}</h1>
        <p className={styles.lead}>{t("guestPlanner.import.text")}</p>
        <dl className={styles.facts}>
          <div><dt>{t("guestPlanner.import.dates")}</dt><dd>{draft.summary.startDate} — {draft.summary.endDate}</dd></div>
          <div><dt>{t("guestPlanner.import.travelers")}</dt><dd>{draft.summary.travelers}</dd></div>
          <div><dt>{t("guestPlanner.import.budget")}</dt><dd>{draft.summary.budget.toLocaleString(locale)} BYN</dd></div>
        </dl>
        <div className={styles.places}>
          <strong><MapPinned size={17} />{t("guestPlanner.import.places")}</strong>
          <ol>{draft.summary.placeNames.map((name) => <li key={name}>{name}</li>)}</ol>
        </div>
        {!isAuthenticated || isGuest ? (
          <div className={styles.notice}><p>{t("guestPlanner.import.authRequired")}</p><button type="button" className={styles.primary} onClick={continueAuth}>{t("guestPlanner.import.signIn")}</button></div>
        ) : (
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={cancelImport} disabled={status === "importing"}>{t("guestPlanner.import.cancel")}</button>
            <button type="button" className={styles.primary} onClick={() => void confirmImport()} disabled={status === "importing"}>{status === "importing" ? <LoaderCircle className={styles.spinner} /> : <CheckCircle2 size={18} />}{status === "importing" ? t("guestPlanner.import.importing") : t("guestPlanner.import.confirm")}</button>
          </div>
        )}
        {status === "error" && <div className={styles.error} role="alert"><AlertTriangle size={18} />{message}<button type="button" onClick={() => setStatus("ready")}>{t("guestPlanner.actions.retry")}</button></div>}
      </div>
    </section>
  );
}
