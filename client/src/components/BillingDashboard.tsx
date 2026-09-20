"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, CreditCard, Headphones, Landmark, Loader2, ShieldCheck, Users, UserRound } from "lucide-react";
import { api, ApiError } from "@/lib/apiClient";
import { getLocaleFromPath, DEFAULT_LOCALE, withLocale } from "@/i18n/locales";
import { subscriptionTierName } from "@/lib/subscriptionI18n";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { SubscriptionTier } from "@/types/subscription";
import type { BillingMode, BillingPayment, BillingPaymentMethod, BillingPeriod } from "@/types/billing";
import { EscortRequestForm } from "./EscortRequestForm";
import styles from "./BillingDashboard.module.scss";

const SELECTABLE_PAID_TIERS = [SubscriptionTier.PAID, SubscriptionTier.ESCORT] as const;

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}

function paymentLabel(payment: BillingPayment) {
  return `${payment.amount.toFixed(2)} ${payment.currency}`;
}

function testerQueryEnabled(value: string | null): boolean {
  return value === "1" || value === "true";
}

export function BillingDashboard() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const tripId = searchParams.get("tripId");
  const reason = searchParams.get("reason");
  const revealTester = testerQueryEnabled(searchParams.get("tester"));
  const {
    tier, subscription, payments, plans, provider, tester, qaPaidOverride, isLoading,
    loadSubscription, loadTripAccess,
  } = useSubscriptionStore();
  const tripAccess = useSubscriptionStore((state) => tripId ? state.tripAccess[tripId] : undefined);
  const effectiveTier = tripAccess?.tier ?? tier;
  const effectiveSubscription = tripAccess?.subscription ?? subscription;
  const annualEnabled = provider?.annualEnabled === true;
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [selectedTier, setSelectedTier] = useState<SubscriptionTier.PAID | SubscriptionTier.ESCORT>(SubscriptionTier.PAID);
  const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>("card");
  const [groupMode, setGroupMode] = useState<Exclude<BillingMode, "unselected">>("individual");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [testerSecret, setTesterSecret] = useState("");
  const [escortOpen, setEscortOpen] = useState(false);
  const [qaPaidSubmitting, setQaPaidSubmitting] = useState(false);

  useEffect(() => {
    void loadSubscription().catch(() => undefined);
  }, [loadSubscription]);

  useEffect(() => {
    if (!tripId) return;
    void loadTripAccess(tripId).then((access) => {
      if (access.billingMode === "organizer" || access.billingMode === "individual") setGroupMode(access.billingMode);
    }).catch(() => undefined);
  }, [loadTripAccess, tripId]);

  useEffect(() => {
    const requested = searchParams.get("plan");
    if (requested === SubscriptionTier.PAID || requested === SubscriptionTier.ESCORT) {
      setSelectedTier(requested);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!annualEnabled && period !== "monthly") setPeriod("monthly");
  }, [annualEnabled, period]);

  const plan = useMemo(
    () => plans.find((item) => item.tier === selectedTier && item.period === period),
    [period, plans, selectedTier]
  );
  const hasPlaceholder = plans.some((item) => item.placeholderPrice && (item.period === "monthly" || annualEnabled));
  const tripReady = !tripId || Boolean(tripAccess);
  const paymentProviderReady = !provider || provider.mode === "mock" || provider.webpayReady;

  const statusLabel = (status: BillingPayment["status"]) => t(`billing.status${status.charAt(0).toUpperCase()}${status.slice(1)}`);
  const periodLabel = (value: BillingPeriod) => t(`billing.${value === "monthly" ? "monthly" : "annual"}`);
  const methodLabel = (value: BillingPaymentMethod) => t(`billing.${value === "card" ? "card" : "erip"}`);

  async function setQaPaidMode(enabled: boolean) {
    if (qaPaidSubmitting) return;
    setQaPaidSubmitting(true);
    setError("");
    try {
      await api.patch("/billing/qa/paid-mode", { enabled });
      await loadSubscription();
      if (tripId) await loadTripAccess(tripId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("billing.qaPlanToggleError"));
    } finally {
      setQaPaidSubmitting(false);
    }
  }

  async function changeGroupMode(mode: Exclude<BillingMode, "unselected">) {
    if (!tripId || !tripAccess?.isOrganizer || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await api.patch(`/billing/trips/${encodeURIComponent(tripId)}/mode`, { mode });
      setGroupMode(mode);
      await loadTripAccess(tripId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function checkout() {
    if (tripId && !tripAccess) return;
    setSubmitting(true);
    setError("");
    try {
      if (tripId && tripAccess?.billingMode === "organizer" && !tripAccess.isOrganizer && !tripAccess.groupCovered) {
        throw new Error(t("billing.organizerPending"));
      }
      if (tripId && tripAccess?.isOrganizer) {
        await api.patch(`/billing/trips/${encodeURIComponent(tripId)}/mode`, { mode: groupMode });
      }
      const targetKind = tripId && groupMode === "organizer" && tripAccess?.isOrganizer ? "trip" : "user";
      const idempotencyKey = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? `checkout-${crypto.randomUUID()}`
        : `checkout-${Date.now()}-${Math.random()}`;
      const result = await api.post<{ payment: BillingPayment; mock: boolean; checkoutUrl?: string }>("/billing/checkout", {
        tier: selectedTier,
        period,
        paymentMethod,
        targetKind,
        tripId: tripId ?? null,
        idempotencyKey,
      });
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      if (result.mock) {
        router.push(withLocale(`/dashboard/profile/billing/mock/${encodeURIComponent(result.payment.id)}`, locale));
        return;
      }
      await loadSubscription();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function claimTester() {
    setSubmitting(true);
    setError("");
    try {
      await api.post("/billing/tester/claim", { secret: testerSecret });
      setTesterSecret("");
      await loadSubscription();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  function testerTarget() {
    const canGrantTrip = Boolean(tripId && groupMode === "organizer" && tripAccess?.isOrganizer);
    return {
      targetKind: canGrantTrip ? "trip" as const : "user" as const,
      tripId: canGrantTrip ? tripId : null,
    };
  }

  async function testerGrant(grantTier: SubscriptionTier.PAID | SubscriptionTier.ESCORT) {
    setSubmitting(true);
    setError("");
    try {
      await api.post("/billing/tester/grant", {
        ...testerTarget(),
        tier: grantTier,
        days: 30,
      });
      await loadSubscription();
      if (tripId) await loadTripAccess(tripId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function testerRevoke() {
    setSubmitting(true);
    setError("");
    try {
      await api.post("/billing/tester/revoke", testerTarget());
      await loadSubscription();
      if (tripId) await loadTripAccess(tripId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (isLoading && plans.length === 0) return <div className={styles.loading}><Loader2 size={18} />{t("billing.loading")}</div>;

  return (
    <div className={styles.root}>
      <section className={styles.summary}>
        <div><span>{t("billing.current")}</span><strong>{subscriptionTierName(t, effectiveTier)}</strong></div>
        {effectiveSubscription?.endDate && <div><span>{t("billing.until")}</span><strong>{formatDate(effectiveSubscription.endDate, locale)}</strong></div>}
        {tester && revealTester && <div className={styles.testerBadge}><ShieldCheck size={15} /> {t("billing.testerBadge")}</div>}
      </section>

      <section className={styles.card}>
        <div className={styles.qaPlanHeader}>
          <div>
            <h2>{t("billing.qaPlanToggleTitle")}</h2>
            <p className={styles.muted}>{t("billing.qaPlanToggleDesc")}</p>
          </div>
          <div className={styles.qaPlanToggle} aria-label={t("billing.qaPlanToggleTitle")}>
            <span className={!qaPaidOverride ? styles.qaPlanLabelActive : styles.qaPlanLabel}>{t("billing.qaFree")}</span>
            <button
              type="button"
              role="switch"
              aria-checked={qaPaidOverride}
              aria-label={t("billing.qaPlanToggleTitle")}
              className={qaPaidOverride ? styles.qaSwitchOn : styles.qaSwitch}
              onClick={() => void setQaPaidMode(!qaPaidOverride)}
              disabled={qaPaidSubmitting}
            >
              <span className={styles.qaSwitchKnob} />
            </button>
            <span className={qaPaidOverride ? styles.qaPlanLabelActive : styles.qaPlanLabel}>
              {qaPaidSubmitting ? <Loader2 size={14} /> : null}
              {t("billing.qaPaid")}
            </span>
          </div>
        </div>
      </section>

      {hasPlaceholder && <div className={styles.warning}>{t("billing.placeholder")}</div>}
      {provider && !provider.webpayReady && <div className={styles.note}>{t("billing.webpayPending")}</div>}
      {reason === "group_invite" && tripAccess?.billingMode === "individual" && tripAccess.paymentRequired && <div className={styles.note}>{t("billing.inviteReason")}</div>}
      {reason === "group_access" && tripAccess?.paymentRequired && <div className={styles.note}>{t("billing.groupAccessReason")}</div>}
      {tripAccess?.billingMode === "organizer" && tripAccess.groupCovered && <div className={styles.note}>{t("billing.organizerCovered")}</div>}
      {tripAccess?.billingMode === "organizer" && !tripAccess.groupCovered && !tripAccess.isOrganizer && <div className={styles.warning}>{t("billing.organizerPending")}</div>}
      {tripAccess?.billingMode === "individual" && tripId && <div className={styles.note}>{t("billing.individualInfo")}</div>}
      {error && <div className={styles.error}>{error}</div>}

      {tripId && tripAccess?.isOrganizer && (
        <section className={styles.card}>
          <h2>{t("billing.groupTitle")}</h2>
          <div className={styles.choiceGrid}>
            <button type="button" className={groupMode === "organizer" ? styles.choiceActive : styles.choice} onClick={() => void changeGroupMode("organizer")} disabled={submitting}>
              <Users size={20} /><span>{t("billing.organizer")}</span>
            </button>
            <button type="button" className={groupMode === "individual" ? styles.choiceActive : styles.choice} onClick={() => void changeGroupMode("individual")} disabled={submitting}>
              <UserRound size={20} /><span>{t("billing.individual")}</span>
            </button>
          </div>
        </section>
      )}

      <section className={styles.card}>
        <h2>{t("billing.choose")}</h2>
        {annualEnabled && (
          <div className={styles.toggleRow}>
            <button type="button" className={period === "monthly" ? styles.activePill : styles.pill} onClick={() => setPeriod("monthly")}>{t("billing.monthly")}</button>
            <button type="button" className={period === "annual" ? styles.activePill : styles.pill} onClick={() => setPeriod("annual")}>{t("billing.annual")}</button>
          </div>
        )}
        <div className={styles.planGrid}>
          {SELECTABLE_PAID_TIERS.map((item) => {
            const itemPlan = plans.find((candidate) => candidate.tier === item && candidate.period === period);
            return (
              <button key={item} type="button" className={selectedTier === item ? styles.planActive : styles.plan} onClick={() => setSelectedTier(item)}>
                <strong>{subscriptionTierName(t, item)}</strong>
                <span>{itemPlan ? `${itemPlan.amount.toFixed(2)} ${itemPlan.currency}` : "—"}</span>
                {selectedTier === item && <CheckCircle2 size={18} />}
              </button>
            );
          })}
        </div>
        <h3>{t("billing.method")}</h3>
        <div className={styles.choiceGrid}>
          <button type="button" className={paymentMethod === "card" ? styles.choiceActive : styles.choice} onClick={() => setPaymentMethod("card")}><CreditCard size={20} /><span>{t("billing.card")}</span></button>
          <button type="button" className={paymentMethod === "erip" ? styles.choiceActive : styles.choice} onClick={() => setPaymentMethod("erip")}><Landmark size={20} /><span>{t("billing.erip")}</span></button>
        </div>
        {!(tripAccess?.billingMode === "organizer" && !tripAccess.isOrganizer) && (
          <button type="button" className={styles.payButton} onClick={() => void checkout()} disabled={submitting || !plan || !tripReady || !paymentProviderReady}>
            {submitting ? <Loader2 size={17} /> : <CreditCard size={17} />}
            {provider?.mode === "webpay" && !provider.webpayReady
              ? t("billing.webpayPendingAction")
              : `${t("billing.pay")}${plan ? ` · ${plan.amount.toFixed(2)} ${plan.currency}` : ""}`}
          </button>
        )}
      </section>

      {effectiveTier === SubscriptionTier.ESCORT && (
        <section className={styles.card}>
          <h2>{t("billing.escortAccessTitle")}</h2>
          <p className={styles.muted}>{t("billing.escortAccessDesc")}</p>
          <button type="button" className={styles.payButton} onClick={() => setEscortOpen(true)}>
            <Headphones size={17} />
            {t("billing.escortRequest")}
          </button>
        </section>
      )}

      <section className={styles.card}>
        <h2>{t("billing.history")}</h2>
        {payments.length === 0 ? <p className={styles.muted}>{t("billing.noPayments")}</p> : (
          <div className={styles.history}>
            {payments.map((payment) => (
              <div key={payment.id} className={styles.paymentRow}>
                <div><strong>{subscriptionTierName(t, payment.tier)}</strong><span>{methodLabel(payment.paymentMethod)} · {periodLabel(payment.period)}</span></div>
                <div><strong>{paymentLabel(payment)}</strong><span>{statusLabel(payment.status)}</span></div>
              </div>
            ))}
          </div>
        )}
      </section>

      {escortOpen && <EscortRequestForm tripId={tripId} onClose={() => setEscortOpen(false)} />}

      {revealTester && <section className={styles.card}>
        <h2>{t("billing.tester")}</h2>
        {!tester ? (
          <div className={styles.secretRow}>
            <input type="password" value={testerSecret} onChange={(event) => setTesterSecret(event.target.value)} placeholder={t("billing.testerCode")} />
            <button type="button" onClick={() => void claimTester()} disabled={!testerSecret || submitting}>{t("billing.activateTester")}</button>
          </div>
        ) : (
          <div className={styles.testerActions}>
            <button type="button" onClick={() => void testerGrant(SubscriptionTier.PAID)} disabled={submitting}>{t("billing.grantPaid")}</button>
            <button type="button" onClick={() => void testerGrant(SubscriptionTier.ESCORT)} disabled={submitting}>{t("billing.grantEscort")}</button>
            <button type="button" onClick={() => void testerRevoke()} disabled={submitting}>{t("billing.revoke")}</button>
          </div>
        )}
      </section>}
    </div>
  );
}
