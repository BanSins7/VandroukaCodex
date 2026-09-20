"use client";

import { useEffect, useMemo, useState } from "react";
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
import { hasCmsBody, useCmsPage } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import { getLocaleFromPath, normalizeAppLocale, withLocale } from "@/i18n/locales";
import { api } from "@/lib/apiClient";
import type { BillingPlan, BillingProviderState } from "@/types/billing";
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
  const cmsPage = useCmsPage("tariffs");
  const cmsBodyEnabled = hasCmsBody(cmsPage);
  const plannerHref = withLocale("/planner", locale);
  const [billing, setBilling] = useState<Billing>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [billingPlans, setBillingPlans] = useState<BillingPlan[]>([]);
  const [billingProvider, setBillingProvider] = useState<BillingProviderState | null>(null);
  const annualEnabled = billingProvider?.annualEnabled === true;

  useEffect(() => {
    void api.get<{ items: BillingPlan[]; provider?: BillingProviderState }>("/billing/plans", { skipAuth: true })
      .then((data) => {
        setBillingPlans(Array.isArray(data.items) ? data.items : []);
        setBillingProvider(data.provider ?? null);
      })
      .catch(() => undefined);
  }, []);
  const fallbackFaq = useMemo(() => FAQ_KEYS
    .filter((item) => annualEnabled || item !== "annual")
    .map((item) => ({
      id: `pricing-${item}`,
      question: t(`pricing.faq.${item}.q`),
      answer: t(`pricing.faq.${item}.a`),
      body: null,
    })), [annualEnabled, t]);
  const cmsFaqItems = useMemo(() => (cmsPage?.blocks ?? [])
    .filter((block) => block.kind === "faq" && block.title?.trim())
    .map((block) => ({ id: String(block.id), question: block.title?.trim() || "", answer: "", body: block.body ?? null })), [cmsPage?.blocks]);
  const faqItems = cmsFaqItems.length ? cmsFaqItems : fallbackFaq;
  const nonFaqBlocks = (cmsPage?.blocks ?? []).filter((block) => block.kind !== "faq");
  const annualDiscountPercent = useMemo(() => {
    const monthly = billingPlans.find((plan) => plan.tier === SubscriptionTier.PAID && plan.period === "monthly");
    const annual = billingPlans.find((plan) => plan.tier === SubscriptionTier.PAID && plan.period === "annual");
    if (!monthly || !annual || monthly.amount <= 0) return null;
    const fullYear = monthly.amount * 12;
    if (annual.amount >= fullYear) return null;
    return Math.round((1 - annual.amount / fullYear) * 100);
  }, [billingPlans]);

  return (
    <div>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className={styles.hero}>
        <div className={styles.heroLabel}>
          <Crown size={13} />
          {t("pricing.label")}
        </div>
        <h1 className={styles.heroTitle}>
          {cmsPage?.title || t("pricing.title")}
        </h1>
        <p className={styles.heroSubtitle}>
          {cmsPage?.subtitle || t("pricing.subtitle")}
        </p>
        {nonFaqBlocks.length > 0 ? (
          <CmsPageBlocks blocks={nonFaqBlocks} />
        ) : cmsBodyEnabled && (
          <div className={styles.cmsBody}>
            <CmsRichText value={cmsPage?.body} />
          </div>
        )}
        {billingPlans.some((plan) => plan.placeholderPrice && (plan.period === "monthly" || annualEnabled)) && (
          <div className={styles.priceWarning}>
            {t("pricing.testPriceNotice", { defaultValue: "До утверждения финальных тарифов отображаются предварительные цены в BYN." })}
          </div>
        )}

        {/* Annual billing remains implemented on the server but is hidden until enabled. */}
        {annualEnabled && (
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
              {annualDiscountPercent !== null && annualDiscountPercent > 0 && (
                <span className={styles.billingSave}>−{annualDiscountPercent}%</span>
              )}
            </button>
          </div>
        )}
      </section>

      {/* ── Pricing Cards ──────────────────────────────────────────────────── */}
      <div className={styles.pricingGrid}>
        {(Object.values(SubscriptionTier) as SubscriptionTier[]).map((tier) => {
          const info = TIER_FEATURES[tier];
          const isPopular = tier === FEATURED_TIER;
          const isFree = tier === SubscriptionTier.FREE;
          const serverPlan = billingPlans.find((plan) => plan.tier === tier && plan.period === billing);
          const monthlyServerPlan = billingPlans.find((plan) => plan.tier === tier && plan.period === "monthly");
          const monthlyPrice = isFree ? 0 : (monthlyServerPlan?.amount ?? null);
          const displayPrice = isFree ? 0 : (serverPlan?.amount ?? null);
          const period = billing === "annual" ? t("pricing.perYear") : t("pricing.perMonth");
          const originalMonthlyTotal = billing === "annual" && monthlyPrice !== null ? monthlyPrice * 12 : null;
          const annualSavings = originalMonthlyTotal !== null && displayPrice !== null ? Math.max(0, originalMonthlyTotal - displayPrice) : null;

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
                      {displayPrice === null ? "—" : formatPrice(displayPrice, serverPlan?.currency ?? "BYN")}
                    </span>
                    <span className={styles.pricePeriod}>{period}</span>
                    {billing === "annual" && annualSavings !== null && annualSavings > 0 && (
                      <span className={styles.priceOriginal}>
                        {originalMonthlyTotal === null ? "—" : formatPrice(originalMonthlyTotal, monthlyServerPlan?.currency ?? "BYN")}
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
                href={isFree
                  ? plannerHref
                  : withLocale(`/auth?redirect=${encodeURIComponent(withLocale(`/dashboard/profile/billing?plan=${tier}`, locale))}`, locale)}
                className={cn(styles.cardCta, isPopular && styles.cardCtaPrimary)}
              >
                {isFree
                  ? t("pricing.startFree")
                  : t("pricing.choosePlan")}
                <ArrowRight size={14} />
              </Link>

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
                  {item.body ? <CmsRichText value={item.body} /> : <p className={styles.faqAnswer}>{item.answer}</p>}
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
