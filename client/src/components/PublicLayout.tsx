"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/store/authStore";
import { Providers } from "@/components/Providers";
import { ThemeToggle } from "@/components/ui/ThemeSwitcher";
import { getLocaleFromPath, stripLocaleFromPath, withLocale, type AppLocale } from "@/i18n/locales";
import styles from "./PublicLayout.module.scss";

interface PublicLayoutProps {
  children: React.ReactNode;
}

export function PublicLayout({ children }: PublicLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, i18n } = useTranslation();
  const { isAuthenticated } = useAuthStore();
  const locale = getLocaleFromPath(pathname) ?? (i18n.language as AppLocale);
  const href = (path: string) => withLocale(path, locale);
  const activePathname = stripLocaleFromPath(pathname);
  const isActive = (path: string) => activePathname === stripLocaleFromPath(path);

  return (
    <Providers>
    <div className={styles.wrap}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href={href("/")} className={styles.logo}>
            <Sparkles size={22} />
            <span>Vandrouka</span>
          </Link>
          <nav className={styles.nav}>
            <Link href={href("/planner")} className={isActive("/planner") ? styles.active : undefined}>{t("publicLayout.planner")}</Link>
            <Link href={href("/#features")}>{t("landing.navFeatures")}</Link>
            <Link href={href("/tariffs")} className={isActive("/tariffs") ? styles.active : undefined}>{t("publicLayout.tariffs")}</Link>
            <Link href={href("/faq")} className={isActive("/faq") ? styles.active : undefined}>{t("publicLayout.faq")}</Link>
            <Link href={href("/about")} className={isActive("/about") ? styles.active : undefined}>{t("landing.navAbout")}</Link>
            <Link href={href("/contacts")} className={isActive("/contacts") ? styles.active : undefined}>{t("landing.footerContacts")}</Link>
          </nav>
          <div className={styles.actions}>
            <ThemeToggle />
            {isAuthenticated ? (
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => router.push(href("/dashboard/chat"))}
              >
                {t("nav.dashboard")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.btnGhost}
                  onClick={() => router.push(href("/auth"))}
                >
                  {t("landing.loginBtn")}
                </button>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={() => router.push(href("/auth"))}
                >
                  {t("landing.startFree")}
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerCol}>
            <div className={styles.footerBrand}>
              <Sparkles size={18} />
              <span>Vandrouka</span>
            </div>
            <p className={styles.footerColText}>{t("publicLayout.tagline")}</p>
          </div>
          <div className={styles.footerCol}>
            <p className={styles.footerColTitle}>{t("publicLayout.product")}</p>
            <nav className={styles.footerLinks}>
              <Link href={href("/planner")}>{t("publicLayout.planner")}</Link>
              <Link href={href("/tariffs")}>{t("publicLayout.tariffs")}</Link>
              <Link href={href("/faq")}>{t("publicLayout.faq")}</Link>
              <Link href={href("/catalog")}>{t("publicLayout.catalog")}</Link>
            </nav>
          </div>
          <div className={styles.footerCol}>
            <p className={styles.footerColTitle}>{t("publicLayout.company")}</p>
            <nav className={styles.footerLinks}>
              <Link href={href("/about")}>{t("landing.footerAbout")}</Link>
              <Link href={href("/contacts")}>{t("landing.footerContacts")}</Link>
              <Link href={href("/cooperation")}>{t("cooperation.footerLink")}</Link>
              <Link href={href("/privacy")}>{t("landing.footerPrivacy")}</Link>
              <Link href={href("/terms")}>{t("landing.footerTerms")}</Link>
            </nav>
          </div>
          <p className={styles.footerCopy}>
            {t("landing.footerCopy", { year: new Date().getFullYear() })}
          </p>
        </div>
      </footer>
    </div>
    </Providers>
  );
}
