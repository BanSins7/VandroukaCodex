"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  MapPin, Sparkles, Users, CreditCard, Download, Star,
  ChevronRight, Shield, Clock, Globe, Zap, Crown, Check
} from "lucide-react";
import { Button } from "./ui";
import { ThemeToggle } from "./ui/ThemeSwitcher";
import { SubscriptionTier, TIER_FEATURES } from "../types/subscription";
import { subscriptionTierBenefits, subscriptionTierName } from "../lib/subscriptionI18n";
import { TOP_BELARUS_ATTRACTIONS } from "../constants/attractions";
import { ScrollReveal, ScrollStagger, staggerItem } from "./ScrollReveal";
import styles from "./LandingPage.module.scss";

interface LandingPageProps {
  onGetStarted: () => void;
  onLogin: () => void;
}

export function LandingPage({ onGetStarted, onLogin }: LandingPageProps) {
  const { t } = useTranslation();
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setHeaderScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const { scrollY } = useScroll();
  const heroBgY = useTransform(scrollY, [0, 700], [0, -90]);

  const features = [
    { icon: MapPin,    title: t("landing.feature1Title"), desc: t("landing.feature1Desc") },
    { icon: Sparkles,  title: t("landing.feature2Title"), desc: t("landing.feature2Desc") },
    { icon: Users,     title: t("landing.feature3Title"), desc: t("landing.feature3Desc") },
    { icon: CreditCard,title: t("landing.feature4Title"), desc: t("landing.feature4Desc") },
    { icon: Download,  title: t("landing.feature5Title"), desc: t("landing.feature5Desc") },
    { icon: Shield,    title: t("landing.feature6Title"), desc: t("landing.feature6Desc") },
  ];

  const popularPlaces = TOP_BELARUS_ATTRACTIONS.slice(0, 6);

  const plans = [
    { tier: SubscriptionTier.FREE, price: TIER_FEATURES[SubscriptionTier.FREE].price, color: TIER_FEATURES[SubscriptionTier.FREE].color, icon: Zap, popular: false },
    { tier: SubscriptionTier.PAID, price: TIER_FEATURES[SubscriptionTier.PAID].price, color: TIER_FEATURES[SubscriptionTier.PAID].color, icon: Crown, popular: true },
    { tier: SubscriptionTier.ESCORT, price: TIER_FEATURES[SubscriptionTier.ESCORT].price, color: TIER_FEATURES[SubscriptionTier.ESCORT].color, icon: Shield, popular: false },
  ];

  const faqs = [
    { q: t("landing.faq1q"), a: t("landing.faq1a") },
    { q: t("landing.faq2q"), a: t("landing.faq2a") },
    { q: t("landing.faq3q"), a: t("landing.faq3a") },
    { q: t("landing.faq4q"), a: t("landing.faq4a") },
  ];

  return (
    <div className={styles.landing}>
      {/* Параллакс-фон hero */}
      <motion.div
        className={styles.heroBg}
        aria-hidden="true"
        style={{ y: heroBgY }}
      />

      {/* Header */}
      <header className={`${styles.header} ${headerScrolled ? styles.scrolled : ""}`}>
        <div className={styles.headerInner}>
          <div className={styles.logo}>
            <Sparkles size={24} />
            <span>Vandrouka</span>
          </div>
          <nav className={styles.nav}>
            <a href="#features">{t("landing.navFeatures")}</a>
            <a href="#places">{t("landing.navPlaces")}</a>
            <a href="#pricing">{t("landing.navPricing")}</a>
            <a href="#faq">{t("landing.navFaq")}</a>
            <a href="/about">{t("landing.navAbout")}</a>
          </nav>
          <div className={styles.headerActions}>
            <ThemeToggle className={styles.themeToggle} />
            <Button variant="ghost" onClick={onLogin}>{t("landing.loginBtn")}</Button>
            <Button onClick={onGetStarted}>{t("landing.startFree")}</Button>
          </div>
        </div>
      </header>

      {/* Hero — above the fold, CSS-анимации сохранены */}
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <div className={styles.heroBadge}>
            <Globe size={14} />
            {t("landing.heroBadge")}
          </div>
          <h1 className={styles.heroTitle}>{t("landing.heroTitle")}</h1>
          <p className={styles.heroSubtitle}>{t("landing.heroSubtitle")}</p>
          <div className={styles.heroCta}>
            <Button onClick={onGetStarted} className={styles.ctaPrimary}>
              {t("landing.heroCta")} <ChevronRight size={20} />
            </Button>
            <Button variant="outline" onClick={onLogin} className={styles.ctaSecondary}>
              {t("landing.heroLogin")}
            </Button>
          </div>
          <div className={styles.heroStats}>
            <div className={styles.stat}>
              <span className={styles.statValue}>20+</span>
              <span className={styles.statLabel}>{t("landing.statPlaces")}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>AI</span>
              <span className={styles.statLabel}>{t("landing.statGuide")}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>PDF</span>
              <span className={styles.statLabel}>{t("landing.statExport")}</span>
            </div>
          </div>
        </div>
        <div className={styles.heroVisual}>
          <div className={styles.mockChat}>
            <div className={styles.mockChatHeader}>
              <Sparkles size={16} />
              <span>{t("landing.mockChatHeader")}</span>
            </div>
            <div className={styles.mockMessage}>{t("landing.mockMsg1")}</div>
            <div className={styles.mockMessageUser}>{t("landing.mockMsg2")}</div>
            <div className={styles.mockMessage}>{t("landing.mockMsg3")}</div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className={styles.features}>
        <ScrollReveal variant="fadeBlur" className={styles.sectionHeader}>
          <h2>{t("landing.featuresTitle")}</h2>
          <p>{t("landing.featuresSub")}</p>
        </ScrollReveal>
        <ScrollStagger className={styles.featuresGrid}>
          {features.map((feature, idx) => (
            <motion.div
              key={idx}
              className={styles.featureCard}
              variants={staggerItem}
            >
              <div className={styles.featureIcon}>
                <feature.icon size={24} />
              </div>
              <h3>{feature.title}</h3>
              <p>{feature.desc}</p>
            </motion.div>
          ))}
        </ScrollStagger>
      </section>

      {/* Popular Places */}
      <section id="places" className={styles.places}>
        <ScrollReveal variant="fadeBlur" className={styles.sectionHeader}>
          <h2>{t("landing.placesTitle")}</h2>
          <p>{t("landing.placesSub")}</p>
        </ScrollReveal>
        <ScrollStagger className={styles.placesGrid} stagger={0.07}>
          {popularPlaces.map((place) => (
            <motion.div
              key={place.id}
              className={styles.placeCard}
              variants={staggerItem}
            >
              <div className={styles.placeImage}>
                <img src={place.image} alt={place.name} loading="lazy" />
                <div className={styles.placeRating}>
                  <Star size={12} fill="currentColor" /> {place.rating}
                </div>
              </div>
              <div className={styles.placeInfo}>
                <h4>{place.name}</h4>
                <p className={styles.placeCity}>
                  <MapPin size={12} /> {place.city}, {place.region}
                </p>
                <p className={styles.placeDesc}>{place.description}</p>
                <div className={styles.placeMeta}>
                  <span><Clock size={12} /> {place.estimatedTime}</span>
                  <span>{place.entryFee > 0 ? `${place.entryFee} BYN` : t("landing.free")}</span>
                </div>
              </div>
            </motion.div>
          ))}
        </ScrollStagger>
        <ScrollReveal className={styles.placesMore} delay={0.15}>
          <Button variant="outline" onClick={onGetStarted}>
            {t("landing.placesMore")} <ChevronRight size={18} />
          </Button>
        </ScrollReveal>
      </section>

      {/* Pricing */}
      <section id="pricing" className={styles.pricing}>
        <ScrollReveal variant="fadeBlur" className={styles.sectionHeader}>
          <h2>{t("landing.pricingTitle")}</h2>
          <p>{t("landing.pricingSub")}</p>
        </ScrollReveal>
        <ScrollStagger className={styles.pricingGrid} stagger={0.1}>
          {plans.map((plan) => (
            <motion.div
              key={plan.tier}
              className={`${styles.pricingCard} ${plan.popular ? styles.popular : ""}`}
              variants={staggerItem}
            >
              {plan.popular && <div className={styles.popularLabel}>{t("landing.popular")}</div>}
              <div className={styles.pricingIcon} style={{ ["--plan-color" as string]: plan.color }}>
                <plan.icon size={24} />
              </div>
              <h3>{subscriptionTierName(t, plan.tier)}</h3>
              <div className={styles.pricingPrice}>
                {plan.price === 0 ? (
                  <span className={styles.free}>{t("landing.free")}</span>
                ) : (
                  <>
                    <span className={styles.amount}>{plan.price}</span>
                    <span className={styles.currency}>{t("landing.currencyPerPerson")}</span>
                  </>
                )}
              </div>
              <ul className={styles.pricingFeatures}>
                {subscriptionTierBenefits(t, plan.tier).map((f, i) => (
                  <li key={i}><Check size={16} /> {f}</li>
                ))}
              </ul>
              <Button
                onClick={onGetStarted}
                variant={plan.popular ? "primary" : "outline"}
                className={styles.pricingButton}
                style={plan.popular ? { ["--plan-color" as string]: plan.color } : undefined}
              >
                {plan.price === 0 ? t("landing.startFreeBtn") : t("landing.choosePlan")}
              </Button>
            </motion.div>
          ))}
        </ScrollStagger>
      </section>

      {/* FAQ */}
      <section id="faq" className={styles.faq}>
        <ScrollReveal variant="fadeBlur" className={styles.sectionHeader}>
          <h2>{t("landing.faqTitle")}</h2>
        </ScrollReveal>
        <div className={styles.faqList}>
          {faqs.map((faq, idx) => (
            <ScrollReveal key={idx} delay={idx * 0.06}>
              <div
                className={`${styles.faqItem} ${activeFaq === idx ? styles.open : ""}`}
                onClick={() => setActiveFaq(activeFaq === idx ? null : idx)}
              >
                <div className={styles.faqQuestion}>
                  <span>{faq.q}</span>
                  <ChevronRight size={18} className={styles.faqArrow} />
                </div>
                {activeFaq === idx && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    className={styles.faqAnswer}
                  >
                    {faq.a}
                  </motion.div>
                )}
              </div>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <ScrollReveal className={styles.footerInner} variant="fadeUp" duration={0.5}>
          <div className={styles.footerBrand}>
            <Sparkles size={20} />
            <span>{t("landing.footerBrand")}</span>
          </div>
          <div className={styles.footerLinks}>
            <a href="/privacy">{t("landing.footerPrivacy")}</a>
            <a href="/terms">{t("landing.footerTerms")}</a>
            <a href="/contacts">{t("landing.footerContacts")}</a>
            <a href="/about">{t("landing.footerAbout")}</a>
            <a href="https://dioxoid.com" target="_blank" rel="noopener noreferrer">{t("landing.footerDeveloper")}</a>
          </div>
          <p className={styles.footerCopy}>
            {t("landing.footerCopy", { year: new Date().getFullYear() })}
          </p>
        </ScrollReveal>
      </footer>
    </div>
  );
}
