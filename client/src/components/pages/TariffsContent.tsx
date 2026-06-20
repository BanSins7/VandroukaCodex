"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import {
  Check, Zap, Crown, Shield, ArrowRight, ChevronDown,
  Users, MapPin, FileText, MessageSquare, Bell, Ticket,
  Hotel, Car, Headphones, Star,
  type LucideIcon,
} from "lucide-react";
import { TIER_FEATURES, SubscriptionTier } from "@/types/subscription";
import { cn, formatPrice } from "@/lib/utils";
import styles from "./TariffsContent.module.scss";

// ── Icons per tier & per feature ──────────────────────────────────────────────

const TIER_ICONS: Record<SubscriptionTier, React.ReactNode> = {
  [SubscriptionTier.FREE]: <Zap size={20} />,
  [SubscriptionTier.PAID]: <Crown size={20} />,
  [SubscriptionTier.ESCORT]: <Shield size={20} />,
};

// Feature-row key → translation key (label, optional free-tier text)
const COMPARISON_FEATURE_DEFS: Array<{
  key: string;
  icon: LucideIcon;
  free: boolean | string;
  paid: boolean | string;
  escort: boolean | string;
}> = [
  {
    key: "points",
    icon: MapPin,
    free: "pricing.feat.pointsUpTo5",
    paid: true,
    escort: true,
  },
  {
    key: "budget",
    icon: FileText,
    free: true,
    paid: true,
    escort: true,
  },
  {
    key: "pdf",
    icon: FileText,
    free: true,
    paid: true,
    escort: true,
  },
  {
    key: "map",
    icon: MapPin,
    free: "pricing.feat.mapBasic",
    paid: true,
    escort: true,
  },
  {
    key: "organizer",
    icon: Users,
    free: false,
    paid: true,
    escort: true,
  },
  {
    key: "groupChat",
    icon: MessageSquare,
    free: false,
    paid: true,
    escort: true,
  },
  {
    key: "invite",
    icon: Users,
    free: false,
    paid: true,
    escort: true,
  },
  {
    key: "notifications",
    icon: Bell,
    free: false,
    paid: true,
    escort: true,
  },
  {
    key: "history",
    icon: Star,
    free: false,
    paid: true,
    escort: true,
  },
  {
    key: "tickets",
    icon: Ticket,
    free: false,
    paid: false,
    escort: true,
  },
  {
    key: "hotels",
    icon: Hotel,
    free: false,
    paid: false,
    escort: true,
  },
  {
    key: "transfer",
    icon: Car,
    free: false,
    paid: false,
    escort: true,
  },
  {
    key: "support247",
    icon: Headphones,
    free: false,
    paid: false,
    escort: true,
  },
];

const FAQ_KEYS = [
  "freeTrial",
  "howToPay",
  "cancel",
  "escort",
] as const;

type Billing = "monthly" | "annual";

// ── Helpers ───────────────────────────────────────────────────────────────────

function cellRenderer(t: (key: string) => string) {
  return function renderCell(value: boolean | string) {
    if (value === true) {
      return <Check size={16} className={styles.comparisonCheck} />;
    }
    if (value === false) {
      return <span className={styles.comparisonDash}>—</span>;
    }
    return (
      <span style={{ color: "var(--c-brand)", fontWeight: 600 }}>
        {typeof value === "string" && value.includes(".") ? t(value) : value}
      </span>
    );
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TariffsContent() {
  const { t } = useTranslation();
  const [billing, setBilling] = useState<Billing>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const renderCell = cellRenderer(t);

  const tierDescKeys: Record<SubscriptionTier, string> = {
    [SubscriptionTier.FREE]: "pricing.descFree",
    [SubscriptionTier.PAID]: "pricing.descPaid",
    [SubscriptionTier.ESCORT]: "pricing.descEscort",
  };

  const popularBadge = t("pricing.popular", "Популярный");

  return (
    <div>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className={styles.heroLabel}>
          <Crown size={13} />
          {t("pricing.label", "Тарифы")}
        </div>
        <h1 className={styles.heroTitle}>
          {t("pricing.title", "Выберите свой тариф")}
        </h1>
        <p className={styles.heroSubtitle}>
          {t("pricing.subtitle",
            "Начните бесплатно — или выберите тариф с расширенными возможностями для групповых поездок и персонального сопровождения."
          )}
        </p>

        {/* Billing toggle */}
        <div className={styles.billingToggle}>
          <button
            type="button"
            className={cn(styles.billingOption, billing === "monthly" && styles.billingOptionActive)}
            onClick={() => setBilling("monthly")}
          >
            {t("pricing.monthly", "Помесячно")}
          </button>
          <button
            type="button"
            className={cn(styles.billingOption, billing === "annual" && styles.billingOptionActive)}
            onClick={() => setBilling("annual")}
          >
            {t("pricing.annual", "За год")}
          </button>
        </div>
      </section>

      {/* ── Pricing Cards ──────────────────────────────────────────────────── */}
      <div className={styles.pricingGrid}>
        {(Object.values(SubscriptionTier) as SubscriptionTier[]).map((tier) => {
          const info = TIER_FEATURES[tier];
          const isPopular = tier === SubscriptionTier.PAID;
          const isFree = info.price === 0;
          const monthlyPrice = info.price;
          const annualPrice = Math.round(info.price * 10);
          const displayPrice = billing === "annual" ? annualPrice : monthlyPrice;
          const period = billing === "annual"
            ? t("pricing.perYear", "/год")
            : t("pricing.perMonth", "/месяц");
          const originalMonthlyTotal = billing === "annual" ? monthlyPrice * 12 : null;
          const annualSavings = originalMonthlyTotal ? originalMonthlyTotal - annualPrice : null;

          return (
            <div
              key={tier}
              className={cn(styles.pricingCard, isPopular && styles.pricingCardFeatured)}
            >
              {isPopular && (
                <span className={styles.pricingBadge}>{popularBadge}</span>
              )}

              <div className={styles.cardHeader}>
                <div
                  className={styles.cardIcon}
                  style={{
                    color: info.color,
                    background: isFree ? "transparent" : `${info.color}14`,
                  }}
                >
                  {TIER_ICONS[tier]}
                </div>
                <h2 className={styles.cardName}>{info.name}</h2>
                <p className={styles.cardDesc}>{t(tierDescKeys[tier])}</p>
              </div>

              {/* Price */}
              <div className={styles.priceBlock}>
                {isFree ? (
                  <span className={styles.priceFree}>
                    {t("pricing.free", "Бесплатно")}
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
                {info.features.map((f) => (
                  <li key={f} className={styles.featureItem}>
                    <Check size={14} className={styles.featureCheck} />
                    {t(f)}
                  </li>
                ))}
              </ul>

              {/* CTA */}
              <Link
                href="/auth"
                className={cn(styles.cardCta, isPopular && styles.cardCtaPrimary)}
              >
                {isFree
                  ? t("pricing.startFree", "Начать бесплатно")
                  : t("pricing.choosePlan", "Выбрать тариф")}
                <ArrowRight size={14} />
              </Link>

              {tier === SubscriptionTier.ESCORT && (
                <Link
                  href="/dashboard/booking"
                  className={styles.cardCtaSecondary}
                >
                  <Headphones size={13} />
                  {t("pricing.escortRequest", "Оставить заявку")}
                </Link>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Feature Comparison ────────────────────────────────────────────── */}
      <section className={styles.comparisonSection}>
        <h2 className={styles.comparisonTitle}>
          {t("pricing.compareTitle", "Сравнение тарифов")}
        </h2>
        <p className={styles.comparisonSubtitle}>
          {t("pricing.compareSubtitle", "Все функции платформы в одной таблице")}
        </p>
        <div className={styles.comparisonTableWrapper}>
          <table className={styles.comparisonTable}>
            <thead>
              <tr>
                <th>{t("pricing.featureHeader")}</th>
                <th>{t("subscription.tiers.free")}</th>
                <th>{t("subscription.tiers.paid")}</th>
                <th>{t("subscription.tiers.escort")}</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_FEATURE_DEFS.map((row) => {
                const Icon = row.icon;
                return (
                  <tr key={row.key}>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span style={{ color: "var(--c-text-faint)", display: "inline-flex" }}>
                          <Icon size={14} />
                        </span>
                        {t(`pricing.feat.${row.key}` as const)}
                      </span>
                    </td>
                    <td>{renderCell(row.free as boolean | string)}</td>
                    <td>{renderCell(row.paid as boolean | string)}</td>
                    <td>{renderCell(row.escort as boolean | string)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────────────────────── */}
      <section className={styles.faqSection}>
        <h2 className={styles.faqTitle}>
          {t("pricing.faqTitle", "Часто задаваемые вопросы")}
        </h2>
        <div className={styles.faqList}>
          {FAQ_KEYS.map((key, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={key}
                className={cn(styles.faqItem, isOpen && styles.faqItemOpen)}
              >
                <button
                  type="button"
                  className={styles.faqTrigger}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                >
                  <span>{t(`pricing.faq.${key}.q`)}</span>
                  <ChevronDown
                    size={16}
                    className={cn(styles.faqChevron, isOpen && styles.faqChevronOpen)}
                  />
                </button>
                <div className={cn(styles.faqBody, isOpen && styles.faqBodyOpen)}>
                  <p className={styles.faqAnswer}>{t(`pricing.faq.${key}.a`)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Bottom CTA ────────────────────────────────────────────────────── */}
      <section className={styles.bottomCta}>
        <h2 className={styles.bottomCtaTitle}>
          {t("pricing.ctaTitle", "Готовы начать путешествие?")}
        </h2>
        <p className={styles.bottomCtaText}>
          {t("pricing.ctaText", "Создайте первый маршрут бесплатно — без карты и без ограничений по времени.")}
        </p>
        <Link href="/auth" className={styles.bottomCtaBtn}>
          {t("pricing.startFree", "Начать бесплатно")}
          <ArrowRight size={16} />
        </Link>
      </section>
    </div>
  );
}
