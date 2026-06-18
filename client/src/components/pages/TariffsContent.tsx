"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslation } from "react-i18next";
import {
  Check, Zap, Crown, Shield, ArrowRight, ChevronDown,
  Infinity, Users, MapPin, FileText, MessageSquare, Bell, Ticket,
  Hotel, Car, Headphones, Star,
} from "lucide-react";
import { TIER_FEATURES, SubscriptionTier } from "@/types/subscription";
import { cn, formatPrice } from "@/lib/utils";
import styles from "./TariffsContent.module.scss";

// ── Tier config ───────────────────────────────────────────────────────────────

const TIER_ICONS = {
  [SubscriptionTier.FREE]: <Zap size={20} />,
  [SubscriptionTier.PAID]: <Crown size={20} />,
  [SubscriptionTier.ESCORT]: <Shield size={20} />,
};

const TIER_DESCRIPTIONS: Record<SubscriptionTier, string> = {
  [SubscriptionTier.FREE]: "Для первого знакомства — базовые функции для планирования.",
  [SubscriptionTier.PAID]: "Для активных путешественников — безлимит и групповые поездки.",
  [SubscriptionTier.ESCORT]: "Полный сервис с персональным менеджером и бронированием.",
};

const TIER_BADGES: Record<SubscriptionTier, string | null> = {
  [SubscriptionTier.FREE]: null,
  [SubscriptionTier.PAID]: "Популярный",
  [SubscriptionTier.ESCORT]: null,
};

type Billing = "monthly" | "annual";

// ── FAQ data ──────────────────────────────────────────────────────────────────

const FAQ_ITEMS = [
  {
    q: "Можно ли попробовать бесплатно?",
    a: "Да. Тариф Free доступен сразу после регистрации без ввода банковской карты. Вы можете пользоваться всеми базовыми функциями без ограничения по времени.",
  },
  {
    q: "Как оплатить подписку?",
    a: "Оплата через bePaid — белорусский платёжный шлюз. Принимаются карты Visa, Mastercard, Maestro. Данные карты не хранятся на наших серверах.",
  },
  {
    q: "Можно ли отменить подписку?",
    a: "Да, в любой момент в разделе «Настройки → Подписка». Доступ ко всем функциям сохраняется до конца оплаченного периода.",
  },
  {
    q: "Что входит в тариф Escort?",
    a: "Персональный менеджер берёт на себя бронирование билетов, отелей и трансфера. Онлайн-поддержка 24/7 в течение всей поездки. Идеально для тех, кто хочет путешествовать без забот.",
  },
  {
    q: "Есть ли скидка при годовой оплате?",
    a: "Да. При оплате за год вы получаете 2 месяца бесплатно — экономия 17% относительно помесячной оплаты.",
  },
  {
    q: "Могу ли я пригласить участников в поездку?",
    a: "Функция приглашения участников доступна в тарифах Paid и Escort. Вы можете создавать групповые чаты, делиться маршрутом и распределять бюджет.",
  },
];

// ── Feature comparison matrix ─────────────────────────────────────────────────

interface FeatureRow {
  label: string;
  icon: React.ReactNode;
  free: boolean | string | React.ReactNode;
  paid: boolean | string | React.ReactNode;
  escort: boolean | string | React.ReactNode;
}

const COMPARISON_FEATURES: FeatureRow[] = [
  {
    label: "Точки в маршруте",
    icon: <MapPin size={14} />,
    free: "до 5",
    paid: <Infinity size={14} className={styles.comparisonCheck} />,
    escort: <Infinity size={14} className={styles.comparisonCheck} />,
  },
  {
    label: "Расчёт бюджета",
    icon: <FileText size={14} />,
    free: true,
    paid: true,
    escort: true,
  },
  {
    label: "Экспорт в PDF",
    icon: <FileText size={14} />,
    free: true,
    paid: true,
    escort: true,
  },
  {
    label: "Интерактивная карта",
    icon: <MapPin size={14} />,
    free: "Базовая",
    paid: true,
    escort: true,
  },
  {
    label: "Личный кабинет организатора",
    icon: <Users size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    label: "Групповой чат",
    icon: <MessageSquare size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    label: "Приглашение участников",
    icon: <Users size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    label: "Push-уведомления",
    icon: <Bell size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    label: "История поездок",
    icon: <Star size={14} />,
    free: false,
    paid: true,
    escort: true,
  },
  {
    label: "Бронирование билетов",
    icon: <Ticket size={14} />,
    free: false,
    paid: false,
    escort: true,
  },
  {
    label: "Бронирование отелей",
    icon: <Hotel size={14} />,
    free: false,
    paid: false,
    escort: true,
  },
  {
    label: "Заказ трансфера",
    icon: <Car size={14} />,
    free: false,
    paid: false,
    escort: true,
  },
  {
    label: "Поддержка 24/7",
    icon: <Headphones size={14} />,
    free: false,
    paid: false,
    escort: true,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderCell(value: boolean | string | React.ReactNode) {
  if (value === true) {
    return <Check size={16} className={styles.comparisonCheck} />;
  }
  if (value === false) {
    return <span className={styles.comparisonDash}>—</span>;
  }
  return <span style={{ color: "var(--c-brand)", fontWeight: 600 }}>{value}</span>;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TariffsContent() {
  const { t } = useTranslation();
  const [billing, setBilling] = useState<Billing>("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(null);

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
            {t("pricing.annual", "Ежегодно")}
            <span className={styles.billingSave}>−17%</span>
          </button>
        </div>
      </section>

      {/* ── Pricing Cards ──────────────────────────────────────────────────── */}
      <div className={styles.pricingGrid}>
        {(Object.values(SubscriptionTier) as SubscriptionTier[]).map((tier) => {
          const info = TIER_FEATURES[tier];
          const badge = TIER_BADGES[tier];
          const isPopular = !!badge;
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
              {badge && (
                <span className={styles.pricingBadge}>
                  {t("pricing.popular", "Популярный")}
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
                <h2 className={styles.cardName}>{info.name}</h2>
                <p className={styles.cardDesc}>{TIER_DESCRIPTIONS[tier]}</p>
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
                    {f}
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
                <th>Функция</th>
                <th>Free</th>
                <th>Paid</th>
                <th>Escort</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_FEATURES.map((row) => (
                <tr key={row.label}>
                  <td>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <span style={{ color: "var(--c-text-faint)", display: "inline-flex" }}>
                        {row.icon}
                      </span>
                      {row.label}
                    </span>
                  </td>
                  <td>{renderCell(row.free)}</td>
                  <td>{renderCell(row.paid)}</td>
                  <td>{renderCell(row.escort)}</td>
                </tr>
              ))}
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
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className={cn(styles.faqItem, isOpen && styles.faqItemOpen)}
              >
                <button
                  type="button"
                  className={styles.faqTrigger}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    size={16}
                    className={cn(styles.faqChevron, isOpen && styles.faqChevronOpen)}
                  />
                </button>
                <div className={cn(styles.faqBody, isOpen && styles.faqBodyOpen)}>
                  <p className={styles.faqAnswer}>{item.a}</p>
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
