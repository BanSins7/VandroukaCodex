"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePathname, useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Landmark, Loader2, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/apiClient";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";
import { subscriptionTierName } from "@/lib/subscriptionI18n";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import type { BillingPayment } from "@/types/billing";
import styles from "./MockPaymentPage.module.scss";

export function MockPaymentPage({ paymentId }: { paymentId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const loadSubscription = useSubscriptionStore((state) => state.loadSubscription);
  const [payment, setPayment] = useState<BillingPayment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void api.get<{ payment: BillingPayment }>(`/billing/payments/${encodeURIComponent(paymentId)}`)
      .then((response) => { if (!cancelled) setPayment(response.payment); })
      .catch((err) => { if (!cancelled) setError(err instanceof ApiError ? err.message : String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [paymentId]);

  async function resolve(outcome: "paid" | "failed" | "cancelled") {
    setLoading(true);
    setError("");
    try {
      const response = await api.post<{ payment: BillingPayment }>(`/billing/mock/payments/${encodeURIComponent(paymentId)}/resolve`, { outcome });
      setPayment(response.payment);
      if (outcome === "paid") {
        await loadSubscription();
        const returnTripId = response.payment.contextTripId ?? response.payment.tripId;
        router.replace(returnTripId
          ? withLocale(`/dashboard/trip/${encodeURIComponent(returnTripId)}`, locale)
          : withLocale("/dashboard/profile/billing?payment=success", locale));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  if (loading && !payment) return <main className={styles.page}><Loader2 size={28} /><p>{t("billing.mockLoading")}</p></main>;
  if (!payment) return <main className={styles.page}><XCircle size={32} /><p>{error || t("billing.paymentNotFound")}</p></main>;

  const statusKey = `billing.status${payment.status.charAt(0).toUpperCase()}${payment.status.slice(1)}`;
  const periodKey = `billing.${payment.period === "monthly" ? "monthly" : "annual"}`;

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <div className={styles.badge}>{t("billing.mockBadge")}</div>
        <h1>{t("billing.mockTitle")}</h1>
        <p>{t("billing.mockDesc")}</p>
        <div className={styles.details}>
          <div><span>{t("billing.amount")}</span><strong>{payment.amount.toFixed(2)} {payment.currency}</strong></div>
          <div><span>{t("billing.method")}</span><strong>{payment.paymentMethod === "card" ? <><CreditCard size={15} /> {t("billing.cardShort")}</> : <><Landmark size={15} /> {t("billing.erip")}</>}</strong></div>
          <div><span>{t("billing.plan")}</span><strong>{subscriptionTierName(t, payment.tier)} · {t(periodKey)}</strong></div>
          <div><span>{t("billing.status")}</span><strong>{t(statusKey)}</strong></div>
        </div>
        {error && <div className={styles.error}>{error}</div>}
        {payment.status === "pending" || payment.status === "processing" ? (
          <div className={styles.actions}>
            <button className={styles.success} type="button" disabled={loading} onClick={() => void resolve("paid")}><CheckCircle2 size={17} /> {t("billing.successPayment")}</button>
            <button type="button" disabled={loading} onClick={() => void resolve("failed")}><XCircle size={17} /> {t("billing.failedPayment")}</button>
            <button type="button" disabled={loading} onClick={() => void resolve("cancelled")}>{t("billing.cancelPayment")}</button>
          </div>
        ) : (
          <button type="button" onClick={() => router.replace(withLocale("/dashboard/profile/billing", locale))}>{t("billing.backBilling")}</button>
        )}
      </section>
    </main>
  );
}
