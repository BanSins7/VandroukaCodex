"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Globe, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/store/authStore";
import { Providers } from "@/components/Providers";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import {
  cmsLinksForZone,
  cmsMediaForSlot,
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

interface PublicLayoutProps {
  children: React.ReactNode;
}

function fallbackLink(id: string, zone: CmsSiteLink["zone"], label: string, href: string, position: number): CmsSiteLink {
  return { id, zone, label, href, position, external: false };
}

function legalNameAsIp(value?: string | null) {
  if (!value) return "";
  return value.replace(/^\s*самозанятый\s+/iu, "ИП ");
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const { settings, links, media } = useCmsSiteContent();
  const { isAuthenticated } = useAuthStore();
  const { changeLocale, pendingLocale } = useLocaleController();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const publicHeaderRef = useRef<HTMLElement>(null);
  useEffect(() => setMobileMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileMenuOpen(false);
        menuToggleRef.current?.focus({ preventScroll: true });
      }
    };
    const onPointerdown = (event: PointerEvent) => {
      if (!publicHeaderRef.current?.contains(event.target as Node)) setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKeydown);
    document.addEventListener("pointerdown", onPointerdown);
    return () => { document.removeEventListener("keydown", onKeydown); document.removeEventListener("pointerdown", onPointerdown); };
  }, [mobileMenuOpen]);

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

  const cmsLegalLinks = cmsLinksForZone(links, "landing-legal").filter((item) => !item.href.includes("payment-info"));
  const legalLinks = cmsLegalLinks.length
    ? cmsLegalLinks
    : [
        fallbackLink("privacy", "landing-legal", t("footer.privacy"), "/privacy", 0),
        fallbackLink("terms", "landing-legal", t("footer.terms"), "/terms", 1),
        fallbackLink("cooperation", "landing-legal", t("footer.cooperation"), "/cooperation", 2),
      ];
  const companyName = legalNameAsIp(settings.companyLegalName);
  const webpayLogoUrl = cmsMediaForSlot(media, "payment.webpay-logo", "/payments/webpay.webp");
  const paymentSchemesUrl = "/payments/payment-schemes-approved.webp";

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
        <header ref={publicHeaderRef} className={styles.header}>
          <div className={styles.headerInner}>
            <Link href={href("/")} className={styles.logo} aria-label={`${settings.siteName} — ${t("publicUi.brandDescription")}`}>
              <img
                src={settings.logoUrl}
                alt={`${settings.siteName} — ${t("publicUi.brandDescription")}`}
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
                ref={menuToggleRef}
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
            <nav className={styles.footerLegalLinks} aria-label={t("publicLayout.company")}>
              {legalLinks.map((item) => renderLink(item))}
            </nav>

            <div className={styles.footerRequisites}>
              {companyName && <strong>{companyName}</strong>}
              {settings.unp && <span>{t("contacts.unp")} {settings.unp}</span>}
              {settings.phone && <a href={`tel:${settings.phone.replace(/\s+/g, "")}`}>{settings.phone}</a>}
              {(settings.legalAddress || settings.address) && <span>{settings.legalAddress || settings.address}</span>}
              {settings.hours && <span>{settings.hours}</span>}
            </div>

            <div className={styles.footerPayments}>
              <Link href={href("/payment-info")} className={styles.footerPaymentBlock} aria-label={t("paymentInfo.footerLink")}>
                <img src={webpayLogoUrl} alt="WEBPAY" className={styles.footerWebpay} />
                <img
                  src={paymentSchemesUrl}
                  alt="Visa, Visa Secure, Mastercard SecureCode, Белкарт и Белкарт Интернет Пароль"
                  className={styles.footerSchemes}
                />
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </Providers>
  );
}
