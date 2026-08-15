"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import {
  Check, Zap, Crown, Shield, ArrowRight, ChevronDown,
  Infinity, Users, MapPin, FileText, MessageSquare, Bell,
  Headphones, Star,
} from "lucide-react";
import { TIER_FEATURES, SubscriptionTier } from "@/types/subscription";
import { subscriptionTierBenefits, subscriptionTierName } from "@/lib/subscriptionI18n";
import { cn, formatPrice } from "@/lib/utils";
import { useCmsFaq } from "@/lib/useCmsFaq";
import { getLocaleFromPath, normalizeAppLocale, withLocale } from "@/i18n/locales";
import styles from "./TariffsContent.module.scss";

// ── Tier config ───────────────────────────────────────────────────────────────

const TIER_ICONS = {
  [SubscriptionTier.FREE]: <Zap size={20} />,
  [SubscriptionTier.PAID]: <Crown size={20} />,
  [SubscriptionTier.ESCORT]: <Shield size={20} />,
};

const TIER_DESCRIPTION_KEYS: Record<SubscriptionTier, string> = {
  [SubscriptionTier.FREE]: "pricing.tierDescriptions.free",
  [SubscriptionTier.PAID]: "pricing.tierDescriptions.paid",
  [SubscriptionTier.ESCORT]: "pricing.tierDescriptions.escort",
};

const FEATURED_TIER = SubscriptionTier.PAID;

type Billing = "monthly" | "annual";

// ── FAQ data ──────────────────────────────────────────────────────────────────

const FAQ_KEYS = ["trial", "payment", "cancel", "escort", "annual", "invite"] as const;

// ── Feature comparison matrix ─────────────────────────────────────────────────

interface FeatureRow {
  labelKey: string;
  icon: React.ReactNode;
  free: boolean | string | React.ReactNode;
  paid: boolean | string | React.ReactNode;
  escort: boolean | string | React.ReactNode;
}

const COMPARISON_FEATURES: FeatureRow[] = [
  {
    labelKey: "pricing.comparison.routePoints",
    icon: <MapPin size={14} />,
    free: "pricing.comparison.upTo5",
    paid: <Infinity size={14} className={styles.comparisonCheck} />,
    escort: <Infinity size={14} className={styles.comparisonCheck} />,
  },
  {
    labelKey: "pricing.comparison.budget",
    icon: <FileText size={14} />,
    free: true,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.pdf",
    icon: <FileText size={14} />,
    free: true,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.map",
    icon: <MapPin size={14} />,
    free: "pricing.comparison.basic",
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.organizer",
    icon: <Users size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.groupChat",
    icon: <MessageSquare size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.invites",
    icon: <Users size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.push",
    icon: <Bell size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.history",
    icon: <Star size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    labelKey: "pricing.comparison.support",
    icon: <Headphones size={14} />,
    free: false,
    paid: false,
    escort: true,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderCell(value: boolean | string | React.ReactNode, t: TFunction) {
  if (value === true) {
    return <Check size={16} className={styles.comparisonCheck} />;
  }
  if (value === false) {
    return <span className={styles.comparisonDash} aria-label={t("pricing.notIncluded")}>—</span>;
  }
  if (typeof value === "string") {
    return <span style={{ color: "var(--c-brand)", fontWeight: 600 }}>{t(value)}</span>;
  }
  return <span style={{ color: "var(--c-brand)", fontWeight: 600 }}>{value}</span>;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TariffsContent() {
  const { t, i18n } = useTranslation();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? normalizeAppLocale(i18n.language);
  const plannerHref = withLocale("/planner", locale);
  const authHref = withLocale("/auth", locale);
  const [billing, setBilling] = useState<Billing>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const fallbackFaq = useMemo(() => FAQ_KEYS.map((item) => ({
    id: `pricing-${item}`,
    page: "pricing",
    category: "Оплата",
    question: t(`pricing.faq.${item}.q`),
    answer: t(`pricing.faq.${item}.a`),
  })), [t]);
  const faqItems = useCmsFaq("pricing", fallbackFaq);

  return (
    <div>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className={styles.heroLabel}>
          <Crown size={13} />
          {t("pricing.label")}
        </div>
        <h1 className={styles.heroTitle}>
          {t("pricing.title")}
        </h1>
        <p className={styles.heroSubtitle}>
          {t("pricing.subtitle")}
        </p>

        {/* Billing toggle */}
        <div className={styles.billingToggle}>
          <button
            type="button"
            className={cn(styles.billingOption, billing === "monthly" && styles.billingOptionActive)}
            onClick={() => setBilling("monthly")}
          >
            {t("pricing.monthly")}
          </button>
          <button
            type="button"
            className={cn(styles.billingOption, billing === "annual" && styles.billingOptionActive)}
            onClick={() => setBilling("annual")}
          >
            {t("pricing.annual")}
            <span className={styles.billingSave}>−17%</span>
          </button>
        </div>
      </section>

      {/* ── Pricing Cards ──────────────────────────────────────────────────── */}
      <div className={styles.pricingGrid}>
        {(Object.values(SubscriptionTier) as SubscriptionTier[]).map((tier) => {
          const info = TIER_FEATURES[tier];
          const isPopular = tier === FEATURED_TIER;
          const isFree = info.price === 0;
          const monthlyPrice = info.price;
          const annualPrice = Math.round(info.price * 10);
          const displayPrice = billing === "annual" ? annualPrice : monthlyPrice;
          const period = billing === "annual" ? t("pricing.perYear") : t("pricing.perMonth");
          const originalMonthlyTotal = billing === "annual" ? monthlyPrice * 12 : null;
          const annualSavings = originalMonthlyTotal ? originalMonthlyTotal - annualPrice : null;

          return (
            <div
              key={tier}
              className={cn(styles.pricingCard, isPopular && styles.pricingCardFeatured)}
            >
              {isPopular && (
                <span className={styles.pricingBadge}>
                  {t("pricing.popular")}
                </span>
              )}

              <div className={styles.cardHeader}>
                <div
                  className={styles.cardIcon}
                  style={{
                    color: info.color,
                    // Free-тариф: иконка без серой фоновой подложки (плоская).
                    background: isFree ? "transparent" : `${info.color}14`,
                  }}
                >
                  {TIER_ICONS[tier]}
                </div>
                <h2 className={styles.cardName}>{subscriptionTierName(t, tier)}</h2>
                <p className={styles.cardDesc}>{t(TIER_DESCRIPTION_KEYS[tier])}</p>
              </div>

              {/* Price */}
              <div className={styles.priceBlock}>
                {isFree ? (
                  <span className={styles.priceFree}>
                    {t("pricing.free")}
                  </span>
                ) : (
                  <>
                    <span className={styles.priceAmount}>
                      {formatPrice(displayPrice, info.currency)}
                    </span>
                    <span className={styles.pricePeriod}>{period}</span>
                    {billing === "annual" && annualSavings && (
                      <span className={styles.priceOriginal}>
                        {formatPrice(originalMonthlyTotal, info.currency)}
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Features */}
              <ul className={styles.featuresList}>
                {subscriptionTierBenefits(t, tier).map((f) => (
                  <li key={f} className={styles.featureItem}>
                    <Check size={14} className={styles.featureCheck} />
                    {f}
                  </li>
                ))}
              </ul>

              {/* CTA */}
              <Link
                href={isFree ? plannerHref : authHref}
                className={cn(styles.cardCta, isPopular && styles.cardCtaPrimary)}
              >
                {isFree
                  ? t("pricing.startFree")
                  : t("pricing.choosePlan")}
                <ArrowRight size={14} />
              </Link>

              {tier === SubscriptionTier.ESCORT && (
                <Link
                  href="/dashboard/assistant"
                  className={styles.cardCtaSecondary}
                >
                  <Headphones size={13} />
                  {t("pricing.escortRequest")}
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Feature Comparison ────────────────────────────────────────────── */}
      <section className={styles.comparisonSection}>
        <h2 className={styles.comparisonTitle}>
          {t("pricing.compareTitle")}
        </h2>
        <p className={styles.comparisonSubtitle}>
          {t("pricing.compareSubtitle")}
        </p>
        <div className={styles.comparisonTableWrapper}>
          <table className={styles.comparisonTable}>
            <thead>
              <tr>
                <th>{t("pricing.tableFeature")}</th>
                <th>{subscriptionTierName(t, SubscriptionTier.FREE)}</th>
                <th>{subscriptionTierName(t, SubscriptionTier.PAID)}</th>
                <th>{subscriptionTierName(t, SubscriptionTier.ESCORT)}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_FEATURES.map((row) => (
                <tr key={row.labelKey}>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <span style={{ color: "var(--c-text-faint)", display: "inline-flex" }}>
                        {row.icon}
                      </span>
                      {t(row.labelKey)}
                    </span>
                  </td>
                  <td>{renderCell(row.free, t)}</td>
                  <td>{renderCell(row.paid, t)}</td>
                  <td>{renderCell(row.escort, t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────────────────────── */}
      <section className={styles.faqSection}>
        <h2 className={styles.faqTitle}>
          {t("pricing.faqTitle")}
        </h2>
        <div className={styles.faqList}>
          {faqItems.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.id}
                className={cn(styles.faqItem, isOpen && styles.faqItemOpen)}
              >
                <button
                  type="button"
                  className={styles.faqTrigger}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                >
                  <span>{item.question}</span>
                  <ChevronDown
                    size={16}
                    className={cn(styles.faqChevron, isOpen && styles.faqChevronOpen)}
                  />
                </button>
                <div className={cn(styles.faqBody, isOpen && styles.faqBodyOpen)}>
                  <p className={styles.faqAnswer}>{item.answer}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Bottom CTA ────────────────────────────────────────────────────── */}
      <section className={styles.bottomCta}>
        <h2 className={styles.bottomCtaTitle}>
          {t("pricing.ctaTitle")}
        </h2>
        <p className={styles.bottomCtaText}>
          {t("pricing.ctaText")}
        </p>
        <Link href={plannerHref} className={styles.bottomCtaBtn}>
          {t("pricing.startFree")}
          <ArrowRight size={16} />
        </Link>
      </section>
    </div>
  );
}
