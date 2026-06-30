"use client";

import { ArrowLeft, ChevronDown, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { formatDisplayDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { useShallow } from "zustand/react/shallow";
import { getListedTrips } from "@/lib/tripList";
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

  const { trips, setActiveTrip } = useTripsStore(
    useShallow((s) => ({ trips: s.trips, setActiveTrip: s.setActiveTrip }))
  );
  const userId = useAuthStore((s) => s.user?.id);
  const chatUnread = useTripsStore((s) => s.selectTripUnreadCount(tripId, userId));
  const trip = trips.find((tr) => tr.id === tripId);
  const [tripPickerOpen, setTripPickerOpen] = useState(false);

  const activeKey = useMemo<TripNavKey>(
    () => resolveActiveTripNavKey(normalizedPath, tripId),
    [normalizedPath, tripId]
  );

  const tripHref = (section?: string) => hrefFor(tripSectionHref(tripId, section));

  const handleNewTrip = () => {
    router.push(hrefFor("/onboarding"));
    onNavigate?.();
  };


  const listedTrips = useMemo(() => getListedTrips(trips), [trips]);

  return (
    <nav className={cn(styles.nav, className)} aria-label={t("tripWorkspace.nav.label", "Навигация поездки")}>
      <div className={styles.sidebarTop}>
        <button
          type="button"
          className={styles.brand}
          onClick={() => {
            router.push(hrefFor("/dashboard/trips"));
            onNavigate?.();
          }}
        >
          <strong>Vandrouka</strong>
          <span>{t("tripWorkspace.nav.subtitle", "Travel Planner")}</span>
        </button>

        {listedTrips.length > 0 && (
          <div className={styles.tripPickerWrap}>
            {listedTrips.length > 1 ? (
              <>
                <button
                  type="button"
                  className={cn(styles.tripCurrent, tripPickerOpen && styles.open)}
                  onClick={() => setTripPickerOpen((v) => !v)}
                  aria-expanded={tripPickerOpen}
                >
                  <div className={styles.tripCurrentMain}>
                    <span className={styles.tripCurrentName}>{trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка")}</span>
                    {trip?.startDate && trip?.endDate && (
                      <span className={styles.tripCurrentDates}>
                        {formatDisplayDate(trip.startDate)} – {formatDisplayDate(trip.endDate)}
                      </span>
                    )}
                  </div>
                  <ChevronDown size={16} />
                </button>
                {tripPickerOpen && (
                  <ul className={styles.tripList}>
                    {listedTrips.map((tr) => (
                      <li key={tr.id}>
                        <Link
                          href={hrefFor(`/dashboard/trip/${tr.id}`)}
                          className={cn(styles.tripItem, tr.id === tripId && styles.tripItemActive)}
                          onClick={() => {
                            setActiveTrip(tr.id);
                            setTripPickerOpen(false);
                            onNavigate?.();
                          }}
                        >
                          <span>{tr.name}</span>
                          {tr.startDate && <span className={styles.tripItemMeta}>{formatDisplayDate(tr.startDate)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <div className={styles.tripCurrentMain}>
                <span className={styles.tripCurrentName}>{trip?.name ?? t("tripWorkspace.currentTrip", "Текущая поездка")}</span>
                {trip?.startDate && trip?.endDate && (
                  <span className={styles.tripCurrentDates}>
                    {formatDisplayDate(trip.startDate)} – {formatDisplayDate(trip.endDate)}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <button type="button" className={styles.newTripButton} onClick={handleNewTrip}>
          <Plus size={18} />
          {t("tripWorkspace.newTrip", "Новая поездка")}
        </button>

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
                <span className={styles.linkLabel}>{t(item.labelKey, item.fallback)}</span>
                {unread > 0 && !isActive && (
                  <span className={styles.unreadBadge} aria-label={t("tripWorkspace.chat.unread", "{{count}} непрочитанных", { count: unread })}>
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
          {t("tripWorkspace.backToTrips", "Все поездки")}
        </Link>
      </div>
    </nav>
  );
}
