"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Globe, Menu, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/store/authStore";
import { Providers } from "@/components/Providers";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  getLocaleFromPath,
  normalizeAppLocale,
  stripLocaleFromPath,
  withLocale,
  type AppLocale,
} from "@/i18n/locales";
import { useLocaleController } from "@/i18n/useLocaleController";
import styles from "./PublicLayout.module.scss";

interface PublicLayoutProps {
  children: React.ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const { isAuthenticated } = useAuthStore();
  const { changeLocale, pendingLocale } = useLocaleController();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const locale = getLocaleFromPath(pathname) ?? normalizeAppLocale(i18n.resolvedLanguage ?? i18n.language);
  const href = (path: string) => withLocale(path, locale);
  const activePathname = stripLocaleFromPath(pathname);
  const isActive = (path: string) => activePathname === stripLocaleFromPath(path);

  const publicLinks = [
    { path: "/about", label: t("publicLayout.about") },
    { path: "/planner", label: t("publicLayout.planner") },
    { path: "/catalog", label: t("publicLayout.catalog") },
    { path: "/events", label: t("publicLayout.events") },
    { path: "/tariffs", label: t("publicLayout.tariffs") },
  ];

  const accountPath = isAuthenticated ? "/dashboard" : "/auth";

  return (
    <Providers>
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div className={styles.headerInner}>
            <Link href={href("/")} className={styles.logo} aria-label="BELTRIP — AI travel planner for Belarus">
              <Image
                src="/beltrip-logo.webp"
                alt="BELTRIP — AI travel planner for Belarus"
                width={1833}
                height={568}
                priority
                className={styles.logoImage}
              />
            </Link>

            <nav className={styles.nav} aria-label={t("publicLayout.publicNavigation")}>
              {publicLinks.map((item) => (
                <Link
                  key={item.path}
                  href={href(item.path)}
                  className={isActive(item.path) ? styles.active : undefined}
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className={styles.actions}>
              <div className={styles.languageControl}>
                <Globe size={16} aria-hidden />
                <select
                  value={locale}
                  onChange={(event) => void changeLocale(event.target.value as AppLocale)}
                  aria-label={t("languageSwitcher.title")}
                  disabled={pendingLocale !== null}
                >
                  {SUPPORTED_LOCALES.map((code) => (
                    <option key={code} value={code}>
                      {LOCALE_LABELS[code].name}
                    </option>
                  ))}
                </select>
              </div>

              <ThemeToggle />

              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => router.push(href(accountPath))}
              >
                {t("publicLayout.account")}
              </button>

              <button
                type="button"
                className={styles.menuButton}
                onClick={() => setMobileMenuOpen((open) => !open)}
                aria-expanded={mobileMenuOpen}
                aria-controls="public-mobile-navigation"
                aria-label={mobileMenuOpen ? t("publicLayout.closeMenu") : t("publicLayout.openMenu")}
              >
                {mobileMenuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav id="public-mobile-navigation" className={styles.mobileNav} aria-label={t("publicLayout.publicNavigation")}>
              {publicLinks.map((item) => (
                <Link
                  key={item.path}
                  href={href(item.path)}
                  className={isActive(item.path) ? styles.active : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
        </header>

        <main className={styles.main}>{children}</main>

        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <div className={styles.footerCol}>
              <div className={styles.footerBrand}>
                <Image
                  src="/beltrip-logo.webp"
                  alt="BELTRIP"
                  width={1833}
                  height={568}
                  className={styles.footerLogoImage}
                />
              </div>
              <p className={styles.footerColText}>{t("publicLayout.tagline")}</p>
              <p className={styles.footerProductType}>{t("publicLayout.travelTech")}</p>
            </div>

            <div className={styles.footerCol}>
              <p className={styles.footerColTitle}>{t("publicLayout.product")}</p>
              <nav className={styles.footerLinks}>
                <Link href={href("/planner")}>{t("publicLayout.planner")}</Link>
                <Link href={href("/tariffs")}>{t("publicLayout.tariffs")}</Link>
                <Link href={href("/faq")}>{t("publicLayout.faq")}</Link>
                <Link href={href("/catalog")}>{t("publicLayout.catalog")}</Link>
                <Link href={href("/events")}>{t("publicLayout.events")}</Link>
                <Link href={href("/blog")}>{t("publicLayout.blog")}</Link>
              </nav>
            </div>

            <div className={styles.footerCol}>
              <p className={styles.footerColTitle}>{t("publicLayout.company")}</p>
              <nav className={styles.footerLinks}>
                <Link href={href("/about")}>{t("publicLayout.about")}</Link>
                <Link href={href("/contacts")}>{t("landing.footerContacts")}</Link>
                <Link href={href("/cooperation")}>{t("cooperation.footerLink")}</Link>
                <Link href={href("/privacy")}>{t("landing.footerPrivacy")}</Link>
                <Link href={href("/terms")}>{t("landing.footerTerms")}</Link>
                <Link href={href("/payment-info")}>{t("paymentInfo.footerLink")}</Link>
              </nav>
            </div>

            <p className={styles.footerCopy}>
              {t("landing.footerCopy", { year: new Date().getFullYear() })}
              {" · "}
              <a href="https://dioxoid.com" target="_blank" rel="noopener noreferrer">
                {t("landing.footerDeveloper")}
              </a>
            </p>
          </div>
        </footer>
      </div>
    </Providers>
  );
}
