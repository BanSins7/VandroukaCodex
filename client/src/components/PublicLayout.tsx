"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Globe, Menu, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/store/authStore";
import { Providers } from "@/components/Providers";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import {
  cmsLinksForZone,
  isExternalCmsHref,
  type CmsSiteLink,
} from "@/lib/cmsSiteContent";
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
import { PaymentMarks } from "./PaymentMarks";

interface PublicLayoutProps {
  children: React.ReactNode;
}

function fallbackLink(id: string, zone: CmsSiteLink["zone"], label: string, href: string, position: number): CmsSiteLink {
  return { id, zone, label, href, position, external: false };
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const { settings, links } = useCmsSiteContent();
  const { isAuthenticated } = useAuthStore();
  const { changeLocale, pendingLocale } = useLocaleController();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const locale = getLocaleFromPath(pathname) ?? normalizeAppLocale(i18n.resolvedLanguage ?? i18n.language);
  const href = (path: string) => withLocale(path, locale);
  const activePathname = stripLocaleFromPath(pathname);
  const isActive = (path: string) => !isExternalCmsHref(path) && activePathname === stripLocaleFromPath(path);
  const resolveHref = (item: CmsSiteLink) =>
    item.external || isExternalCmsHref(item.href) ? item.href : href(item.href);

  const cmsPrimaryLinks = cmsLinksForZone(links, "primary");
  const publicLinks = cmsPrimaryLinks.length
    ? cmsPrimaryLinks
    : [
        fallbackLink("about", "primary", t("publicLayout.about"), "/about", 0),
        fallbackLink("planner", "primary", t("publicLayout.planner"), "/planner", 1),
        fallbackLink("catalog", "primary", t("publicLayout.catalog"), "/catalog", 2),
        fallbackLink("events", "primary", t("publicLayout.events"), "/events", 3),
        fallbackLink("tariffs", "primary", t("publicLayout.tariffs"), "/tariffs", 4),
      ];

  const cmsProductLinks = cmsLinksForZone(links, "footer-product");
  const productLinks = cmsProductLinks.length
    ? cmsProductLinks
    : [
        fallbackLink("planner", "footer-product", t("publicLayout.planner"), "/planner", 0),
        fallbackLink("tariffs", "footer-product", t("publicLayout.tariffs"), "/tariffs", 1),
        fallbackLink("faq", "footer-product", t("publicLayout.faq"), "/faq", 2),
        fallbackLink("catalog", "footer-product", t("publicLayout.catalog"), "/catalog", 3),
        fallbackLink("events", "footer-product", t("publicLayout.events"), "/events", 4),
        fallbackLink("blog", "footer-product", t("publicLayout.blog"), "/blog", 5),
      ];

  const cmsCompanyLinks = cmsLinksForZone(links, "footer-company");
  const companyLinks = cmsCompanyLinks.length
    ? cmsCompanyLinks
    : [
        fallbackLink("about", "footer-company", t("publicLayout.about"), "/about", 0),
        fallbackLink("contacts", "footer-company", t("landing.footerContacts"), "/contacts", 1),
        fallbackLink("cooperation", "footer-company", t("cooperation.footerLink"), "/cooperation", 2),
        fallbackLink("privacy", "footer-company", t("landing.footerPrivacy"), "/privacy", 3),
        fallbackLink("terms", "footer-company", t("landing.footerTerms"), "/terms", 4),
        fallbackLink("payment", "footer-company", t("paymentInfo.footerLink"), "/payment-info", 5),
      ];

  const accountPath = isAuthenticated ? "/dashboard" : "/auth";

  const renderLink = (item: CmsSiteLink, className?: string, onClick?: () => void) => {
    const external = item.external || isExternalCmsHref(item.href);
    const resolved = resolveHref(item);
    if (external) {
      return (
        <a
          key={item.id}
          href={resolved}
          className={className}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClick}
        >
          {item.label}
        </a>
      );
    }
    return (
      <Link key={item.id} href={resolved} className={className} onClick={onClick}>
        {item.label}
      </Link>
    );
  };

  return (
    <Providers>
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div className={styles.headerInner}>
            <Link href={href("/")} className={styles.logo} aria-label={`${settings.siteName} — AI travel planner for Belarus`}>
              <img
                src={settings.logoUrl}
                alt={`${settings.siteName} — AI travel planner for Belarus`}
                className={styles.logoImage}
              />
            </Link>

            <nav className={styles.nav} aria-label={t("publicLayout.publicNavigation")}>
              {publicLinks.map((item) => renderLink(item, isActive(item.href) ? styles.active : undefined))}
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
              {publicLinks.map((item) =>
                renderLink(
                  item,
                  isActive(item.href) ? styles.active : undefined,
                  () => setMobileMenuOpen(false),
                ),
              )}
            </nav>
          )}
        </header>

        <main className={styles.main}>{children}</main>

        <footer className={styles.footer}>
          <div className={styles.footerInner}>
            <div className={styles.footerCol}>
              <div className={styles.footerBrand}>
                <img
                  src={settings.logoUrl}
                  alt={settings.siteName}
                  className={styles.footerLogoImage}
                />
              </div>
              <p className={styles.footerColText}>{t("publicLayout.tagline")}</p>
              <p className={styles.footerProductType}>{t("publicLayout.travelTech")}</p>
            </div>

            <div className={styles.footerCol}>
              <p className={styles.footerColTitle}>{t("publicLayout.product")}</p>
              <nav className={styles.footerLinks}>
                {productLinks.map((item) => renderLink(item))}
              </nav>
            </div>

            <div className={styles.footerCol}>
              <p className={styles.footerColTitle}>{t("publicLayout.company")}</p>
              <nav className={styles.footerLinks}>
                {companyLinks.map((item) => renderLink(item))}
              </nav>
            </div>

            <div className={styles.footerCol}>
              <p className={styles.footerColTitle}>{t("paymentInfo.requisitesTitle")}</p>
              <div className={styles.footerLegal}>
                {settings.companyLegalName && <strong>{settings.companyLegalName}</strong>}
                {settings.unp && <span>{t("contacts.unp")}: {settings.unp}</span>}
                {settings.phone && <a href={`tel:${settings.phone.replace(/\s+/g, "")}`}>{settings.phone}</a>}
                {settings.infoEmail && <a href={`mailto:${settings.infoEmail}`}>{settings.infoEmail}</a>}
                {(settings.legalAddress || settings.address) && <span>{settings.legalAddress || settings.address}</span>}
                {settings.hours && <span>{settings.hours}</span>}
                <Link href={href("/payment-info")} className={styles.footerPaymentLink}>{t("paymentInfo.footerLink")}</Link>
                <PaymentMarks compact />
              </div>
            </div>

            <p className={styles.footerCopy}>
              © {new Date().getFullYear()} {settings.footerCopyright}
              {settings.developerUrl && settings.developerName ? (
                <>
                  {" · "}
                  <a href={settings.developerUrl} target="_blank" rel="noopener noreferrer">
                    {settings.developerName}
                  </a>
                </>
              ) : null}
            </p>
          </div>
        </footer>
      </div>
    </Providers>
  );
}
