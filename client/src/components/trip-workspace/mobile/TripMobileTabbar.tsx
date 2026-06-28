"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { DEFAULT_LOCALE, getLocaleFromPath, stripLocaleFromPath, withLocale } from "@/i18n/locales";
import {
  TRIP_MOBILE_TAB_KEYS,
  TRIP_NAV_ITEMS,
  tripSectionHref,
} from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { countUnreadMessages } from "@/lib/tripChatCardActions";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { cn } from "@/lib/utils";
import styles from "./TripMobileTabbar.module.scss";

interface TripMobileTabbarProps {
  tripId: string;
}

export function TripMobileTabbar({ tripId }: TripMobileTabbarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const normalizedPath = stripLocaleFromPath(pathname);
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));
  const { user } = useAuthStore();
  const chatUnread = countUnreadMessages(trip?.groupMessages ?? [], trip?.lastReadMessageId, user?.id);

  if (!mobile?.isMobile || mobile.keyboardOpen) return null;

  const hrefFor = (path: string) => withLocale(path, locale);

  const tabItems = TRIP_MOBILE_TAB_KEYS.map((key) => TRIP_NAV_ITEMS.find((item) => item.key === key)!);

  const moreActive = ["calendar", "booking", "notes", "group"].includes(mobile.activeSection);

  return (
    <nav className={styles.tabbar} aria-label={t("tripWorkspace.mobile.tabbar", "Разделы поездки")}>
      {tabItems.map((item) => {
        const Icon = item.icon;
        const href = hrefFor(tripSectionHref(tripId, item.section));
        const isActive =
          item.section
            ? normalizedPath.endsWith(`/${item.section}`)
            : normalizedPath === `/dashboard/trip/${tripId}` ||
              normalizedPath === `/dashboard/trip/${tripId}/`;

        return (
          <Link
            key={item.key}
            href={href}
            prefetch
            className={cn(styles.tabBtn, isActive && styles.active)}
            aria-label={t(item.labelKey, item.fallback)}
            aria-current={isActive ? "page" : undefined}
            onClick={(event) => {
              event.preventDefault();
              if (!isActive) router.push(href);
              mobile.setMoreOpen(false);
            }}
          >
            <Icon />
            <span className={styles.tabLabel}>{t(item.labelKey, item.fallback)}</span>
            {item.key === "chat" && chatUnread > 0 && !isActive && (
              <span className={styles.tabBadge} aria-hidden>
                {chatUnread > 9 ? "9+" : chatUnread}
              </span>
            )}
          </Link>
        );
      })}

      <button
        type="button"
        className={cn(styles.tabBtn, (moreActive || mobile.moreOpen) && styles.active)}
        onClick={() => mobile.setMoreOpen(!mobile.moreOpen)}
        aria-label={t("tripWorkspace.mobile.more", "Ещё")}
        aria-expanded={mobile.moreOpen}
      >
        <MoreHorizontal />
        <span className={styles.tabLabel}>{t("tripWorkspace.mobile.more", "Ещё")}</span>
      </button>
    </nav>
  );
}
