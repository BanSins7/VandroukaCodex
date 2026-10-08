"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import {
  TRIP_NAV_ITEMS,
  tripSectionHref,
  resolveActiveTripNavKey,
  type TripNavKey,
} from "./tripWorkspaceNavConfig";
import styles from "./TripWorkspaceNav.module.scss";

interface TripWorkspaceNavProps {
  tripId: string;
  onNavigate?: () => void;
  className?: string;
}

export function TripWorkspaceNav({ tripId, onNavigate, className }: TripWorkspaceNavProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const normalizedPath = stripLocaleFromPath(pathname);
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const hrefFor = (path: string) => withLocale(path, locale);

  const { trips } = useTripsStore(
    useShallow((s) => ({ trips: s.trips }))
  );
  const userId = useAuthStore((s) => s.user?.id);
  const chatUnread = useTripsStore((s) => s.selectTripUnreadCount(tripId, userId));
  const trip = trips.find((tr) => tr.id === tripId);

  const activeKey = useMemo<TripNavKey>(
    () => resolveActiveTripNavKey(normalizedPath, tripId),
    [normalizedPath, tripId]
  );

  const tripHref = (section?: string) => hrefFor(tripSectionHref(tripId, section));

  return (
    <nav className={cn(styles.nav, className)} aria-label={t("tripWorkspace.nav.label")}>
      <div className={styles.sidebarTop}>
        <button
          type="button"
          className={styles.brand}
          onClick={() => {
            router.push(hrefFor("/dashboard/trips"));
            onNavigate?.();
          }}
        >
          <strong>BELTRIPPLANNER</strong>
          <span>{t("tripWorkspace.nav.subtitle")}</span>
        </button>

        <div className={styles.tripCurrentMain}>
          <span className={styles.tripCurrentName}>{trip?.name ?? t("tripWorkspace.currentTrip")}</span>
        </div>

        <div className={styles.links}>
          {TRIP_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const href = item.section ? tripHref(item.section) : tripHref();
            const isActive = activeKey === item.key;
            const unread = item.key === "chat" ? chatUnread : 0;
            return (
              <Link
                key={item.key}
                href={href}
                prefetch
                className={cn(styles.link, isActive && styles.active)}
                aria-current={isActive ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  if (!isActive) router.push(href);
                  onNavigate?.();
                }}
              >
                <span className={styles.linkIcon}>
                  <Icon size={18} strokeWidth={2} />
                </span>
                <span className={styles.linkLabel}>{t(item.labelKey)}</span>
                {unread > 0 && !isActive && (
                  <span className={styles.unreadBadge} aria-label={t("tripWorkspace.chat.unread", { count: unread })}>
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </div>

      <div className={styles.sidebarBottom}>
        <Link href={hrefFor("/dashboard/trips")} className={styles.backLink} onClick={() => onNavigate?.()}>
          <ArrowLeft size={16} />
          {t("tripWorkspace.backToTrips")}
        </Link>
      </div>
    </nav>
  );
}
