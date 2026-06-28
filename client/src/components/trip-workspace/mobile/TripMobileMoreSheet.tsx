"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { ArrowLeft, LayoutGrid, UserPlus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import {
  TRIP_MOBILE_MORE_KEYS,
  TRIP_NAV_ITEMS,
  tripSectionHref,
} from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { cn } from "@/lib/utils";
import styles from "./TripMobileMoreSheet.module.scss";

interface TripMobileMoreSheetProps {
  tripId: string;
}

export function TripMobileMoreSheet({ tripId }: TripMobileMoreSheetProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const normalizedPath = stripLocaleFromPath(pathname);

  if (!mobile?.isMobile || !mobile.moreOpen) return null;

  const hrefFor = (path: string) => withLocale(path, locale);
  const moreItems = TRIP_MOBILE_MORE_KEYS.map((key) => TRIP_NAV_ITEMS.find((item) => item.key === key)!);

  const close = () => mobile.setMoreOpen(false);

  const handleInvite = () => {
    router.push(hrefFor(`${tripSectionHref(tripId)}?participants=1`));
    close();
  };

  const handleBackToApp = () => {
    router.push(hrefFor("/dashboard/chat"));
    close();
  };

  return (
    <>
      <button type="button" className={styles.backdrop} aria-label={t("common.close", "Закрыть")} onClick={close} />
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t("tripWorkspace.mobile.more", "Ещё")}>
        <div className={styles.handle} aria-hidden />
        <div className={styles.header}>
          <h2>{t("tripWorkspace.mobile.moreTitle", "Ещё разделы")}</h2>
          <button type="button" className={styles.closeBtn} onClick={close} aria-label={t("common.close", "Закрыть")}>
            <X size={18} />
          </button>
        </div>
        <div className={styles.body}>
          <p className={styles.sectionLabel}>{t("tripWorkspace.nav.sections", "Разделы")}</p>
          <ul className={styles.navList}>
            {moreItems.map((item) => {
              const Icon = item.icon;
              const href = hrefFor(tripSectionHref(tripId, item.section));
              const isActive = item.section ? normalizedPath.endsWith(`/${item.section}`) : false;

              return (
                <li key={item.key}>
                  <Link
                    href={href}
                    prefetch
                    className={cn(styles.navItem, isActive && styles.navItemActive)}
                    onClick={(event) => {
                      event.preventDefault();
                      if (!isActive) router.push(href);
                      close();
                    }}
                  >
                    <Icon size={18} />
                    {t(item.labelKey, item.fallback)}
                  </Link>
                </li>
              );
            })}
          </ul>

          <div className={styles.divider} />

          <p className={styles.sectionLabel}>{t("tripWorkspace.mobile.actions", "Действия")}</p>
          <ul className={styles.navList}>
            <li>
              <button type="button" className={styles.actionItemBrand} onClick={handleInvite}>
                <UserPlus size={18} />
                {t("tripWorkspace.inviteFriends", "Пригласить друзей")}
              </button>
            </li>
            <li>
              <button type="button" className={styles.actionItem} onClick={() => { mobile.openNav(); close(); }}>
                <LayoutGrid size={18} />
                {t("tripWorkspace.mobile.switchTrip", "Сменить поездку")}
              </button>
            </li>
            <li>
              <button type="button" className={styles.actionItem} onClick={handleBackToApp}>
                <ArrowLeft size={18} />
                {t("tripWorkspace.mobile.backToApp", "Выйти в приложение")}
              </button>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
