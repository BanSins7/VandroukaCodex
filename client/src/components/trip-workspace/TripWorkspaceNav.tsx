"use client";

import { ChevronDown, Plane, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import { formatDisplayDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";
import { countUnreadMessages } from "@/lib/tripChatCardActions";
import { useTripsStore } from "@/store/tripsStore";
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

  const { trips, createTrip, setActiveTrip } = useTripsStore();
  const { user } = useAuthStore();
  const trip = trips.find((tr) => tr.id === tripId);
  const [tripPickerOpen, setTripPickerOpen] = useState(false);

  const activeKey = useMemo<TripNavKey>(
    () => resolveActiveTripNavKey(normalizedPath, tripId),
    [normalizedPath, tripId]
  );

  const tripHref = (section?: string) => hrefFor(tripSectionHref(tripId, section));

  const handleNewTrip = async () => {
    const id = await createTrip(t("tripWorkspace.newTripName", "Новая поездка"));
    setActiveTrip(id);
    router.push(hrefFor(`/dashboard/trip/${id}`));
    onNavigate?.();
  };

  const handleInviteFriends = () => {
    router.push(hrefFor(`/dashboard/trip/${tripId}?participants=1`));
    onNavigate?.();
  };

  return (
    <nav className={cn(styles.nav, className)} aria-label={t("tripWorkspace.nav.label", "Навигация поездки")}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Plane size={16} />
          {t("tripWorkspace.nav.tripTools", "Поездка")}
        </h2>
        <button type="button" className={styles.newBtn} onClick={() => void handleNewTrip()} aria-label={t("tripWorkspace.newTrip", "Новая поездка")}>
          <Plus size={16} />
        </button>
      </div>

      <div className={styles.tripPicker}>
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
            {trips.map((tr) => (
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
                  <span className={styles.tripItemName}>{tr.name}</span>
                  {tr.startDate && <span className={styles.tripItemMeta}>{formatDisplayDate(tr.startDate)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.sectionLabel}>{t("tripWorkspace.nav.sections", "Разделы")}</div>

      <div className={styles.links}>
        {TRIP_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const href = item.section ? tripHref(item.section) : tripHref();
          const isActive = activeKey === item.key;
          const unread =
            item.key === "chat"
              ? countUnreadMessages(trip?.groupMessages ?? [], trip?.lastReadMessageId, user?.id)
              : 0;
          return (
            <Link
              key={item.key}
              href={href}
              className={cn(styles.link, isActive && styles.active)}
              onClick={() => onNavigate?.()}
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

      <div className={styles.footer}>
        <Button size="sm" variant="outline" block onClick={handleInviteFriends}>
          {t("tripWorkspace.inviteFriends", "Пригласить друзей")}
        </Button>
        <button type="button" className={styles.alesyaHint} onClick={() => { router.push(tripHref()); onNavigate?.(); }}>
          <Sparkles size={14} />
          {t("tripWorkspace.alesyaHint", "Тегайте @Алеся в чате")}
        </button>
      </div>
    </nav>
  );
}
