"use client";

import { motion, AnimatePresence } from "motion/react";
import { X, Lock, ArrowRight, Loader2 } from "lucide-react";
import { SubscriptionTier, TIER_FEATURES } from "../types/subscription";
import { Button } from "./ui";
import { useTranslation } from "react-i18next";
import { useSubscriptionStore } from "@/store/subscriptionStore";
import styles from "./UpgradeModal.module.scss";

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  requiredTier: SubscriptionTier;
  feature: string;
  onUpgrade: () => void;
  loading?: boolean;
  error?: string | null;
}

export function UpgradeModal({
  isOpen,
  onClose,
  requiredTier,
  feature,
  onUpgrade,
  loading = false,
  error = null,
}: UpgradeModalProps) {
  const { t } = useTranslation();
  const tierInfo = TIER_FEATURES[requiredTier];
  const billingPlans = useSubscriptionStore((state) => state.plans);
  const serverPlan = billingPlans.find((plan) => plan.tier === requiredTier && plan.period === "monthly");
  const tierKey = requiredTier.toLowerCase();
  const tierName = t(`subscription.tiers.${tierKey}`, tierInfo.name);
  const translatedBenefits = t(`subscription.tierBenefits.${tierKey}`, {
    returnObjects: true,
  });
  const benefits = Array.isArray(translatedBenefits) ? translatedBenefits : tierInfo.features;
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={styles.overlay}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={onClose} className={styles.closeButton} aria-label={t("common.close")} title={t("common.close")}>
              <X size={20} />
            </button>

            <div className={styles.icon}>
              <Lock size={32} />
            </div>

            <h2 className={styles.title}>{t('subscription.upgradeRequired')}</h2>
            <p className={styles.description}>
              {t('subscription.upgradeMessage', { tier: tierName })}
            </p>

            <div className={styles.feature}>
              <div className={styles.featureName}>{feature}</div>
              <div className={styles.featureTier} style={{ ["--tier-color" as string]: tierInfo.color }}>
                {tierName}
              </div>
            </div>

            <div className={styles.benefits}>
              <h3>{t("subscription.benefitsTitle")}</h3>
              <ul>
                {benefits.map((feat, idx) => (
                  <li key={idx}>{feat}</li>
                ))}
              </ul>
            </div>

            <div className={styles.pricing}>
              <div className={styles.price}>
                <span className={styles.amount}>{serverPlan ? serverPlan.amount.toFixed(2) : "—"}</span>
                <span className={styles.currency}>{serverPlan?.currency ?? "BYN"}</span>
                <span className={styles.period}>/{t('subscription.perMonth')}</span>
              </div>
            </div>

            {error && (
              <div className={styles.error}>
                {error}
              </div>
            )}

            <div className={styles.actions}>
              <Button variant="outline" onClick={onClose} disabled={loading}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={onUpgrade}
                disabled={loading}
                style={{ ["--btn-bg" as string]: tierInfo.color }}
                className={styles.upgradeBtn}
                rightIcon={loading ? <Loader2 size={18} className={styles.spin} /> : <ArrowRight size={18} />}
              >
                {loading ? t('subscription.processing') : t('subscription.upgradeTo', { plan: tierName })}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
