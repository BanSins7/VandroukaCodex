"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Badge, ConfirmDialog } from "@/components/ui";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import { SubscriptionTier, TIER_FEATURES } from "@/types/subscription";
import { showToast } from "@/lib/toast";
import { api, ApiError } from "@/lib/apiClient";
import { cn } from "@/lib/utils";
import styles from "./SubscriptionScreen.module.scss";

const PLAN_ORDER: SubscriptionTier[] = [
  SubscriptionTier.FREE,
  SubscriptionTier.PAID,
  SubscriptionTier.ESCORT,
];

export function SubscriptionScreen() {
  const { t } = useTranslation();
  const { tier, setTier } = useSubscriptionStore();
  const [upgradeConfirm, setUpgradeConfirm] = useState<string | null>(null);
  const [upgradingPlan, setUpgradingPlan] = useState(false);
  const [currency] = useState<string>("EUR");

  const handleChangePlan = async (planId: string) => {
    const planInfo = TIER_FEATURES[planId as SubscriptionTier];
    if (!planInfo || planInfo.price === 0) {
      setTier(planId as SubscriptionTier);
      showToast.success(t("settings.planChanged", { plan: planInfo?.name ?? planId }));
      setUpgradeConfirm(null);
      return;
    }
    setUpgradingPlan(true);
    try {
      const data = await api.post<{ redirectUrl: string }>("/payments/checkout", {
        kind: "subscription",
        planTier: planId,
        amount: planInfo.price,
        currency,
      });
      window.location.href = data.redirectUrl;
    } catch (err) {
      showToast.error(err instanceof ApiError ? err.message : t("settings.failedPayment"));
      setUpgradeConfirm(null);
    } finally {
      setUpgradingPlan(false);
    }
  };

  const upgradePlan = upgradeConfirm
    ? TIER_FEATURES[upgradeConfirm as SubscriptionTier]
    : null;

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1>{t("subscription.title", "Выберите тариф")}</h1>
        <p>{t("subscription.subtitle", "Раскройте полный потенциал планирования путешествий")}</p>
      </div>

      <div className={styles.planGrid}>
        {PLAN_ORDER.map((tierId) => {
          const info = TIER_FEATURES[tierId];
          const isCurrent = tier === tierId;
          const isFeatured = tierId === SubscriptionTier.PAID;
          return (
            <div
              key={tierId}
              className={cn(
                styles.planCard,
                isFeatured && styles.featured,
                isCurrent && styles.current,
              )}
            >
              <div className={styles.planHeader}>
                <div className={styles.planNameRow}>
                  <h3>{info.name}</h3>
                  {isFeatured && (
                    <Badge tone="brand" size="sm">
                      {t("settings.popular", "Популярный")}
                    </Badge>
                  )}
                </div>
                <div className={styles.planPrice}>
                  {info.price === 0 ? (
                    t("settings.free", "Бесплатно")
                  ) : (
                    <>
                      {info.price} €
                      <span>{t("settings.perMonth", "/ мес.")}</span>
                    </>
                  )}
                </div>
              </div>

              <ul className={styles.planFeatures}>
                {info.features.map((featureKey, i) => (
                  <li key={i}>
                    <Check size={16} />
                    <span>{t(featureKey)}</span>
                  </li>
                ))}
              </ul>

              <div className={styles.planCta}>
                {isCurrent ? (
                  <Button size="sm" variant="outline" disabled block>
                    {t("settings.currentPlan", "Текущий план")}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant={isFeatured ? "primary" : "outline"}
                    block
                    onClick={() => setUpgradeConfirm(tierId)}
                  >
                    {info.price === 0
                      ? t("settings.switchTo", "Переключиться")
                      : t("settings.upgrade", "Улучшить")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        isOpen={!!upgradeConfirm}
        title={`${t("settings.openPayment", "Оплатить")} ${upgradePlan?.name ?? ""}?`}
        message={
          upgradePlan?.price === 0
            ? t("settings.confirmDowngradeMessage", "Переключиться на бесплатный план?")
            : t("settings.confirmPaidMessage", "Подтвердите переход на план {{plan}} за {{price}} €", {
                plan: upgradePlan?.name,
                price: upgradePlan?.price,
                currency,
              })
        }
        confirmLabel={
          upgradingPlan
            ? t("settings.activating", "Активация…")
            : upgradePlan?.price === 0
              ? t("settings.openPayment", "Переключиться")
              : t("settings.activate", "Активировать")
        }
        cancelLabel={t("settings.cancel", "Отмена")}
        onConfirm={() => upgradeConfirm && handleChangePlan(upgradeConfirm)}
        onCancel={() => !upgradingPlan && setUpgradeConfirm(null)}
      />
    </div>
  );
}
