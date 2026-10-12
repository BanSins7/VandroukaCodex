"use client";

import { Menu } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTripsStore } from "@/store/tripsStore";
import { TRIP_NAV_ITEMS } from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { useTripWorkspaceMobile } from "@/contexts/TripWorkspaceMobileContext";
import { cn } from "@/lib/utils";
import styles from "./TripMobileHeader.module.scss";

interface TripMobileHeaderProps {
  tripId: string;
  /** Chat has its own header with integrated menu button */
  hidden?: boolean;
}

export function TripMobileHeader({ tripId, hidden }: TripMobileHeaderProps) {
  const { t } = useTranslation();
  const mobile = useTripWorkspaceMobile();
  const trip = useTripsStore((s) => s.trips.find((tr) => tr.id === tripId));

  if (!mobile?.isMobile) return null;

  const activeItem = TRIP_NAV_ITEMS.find((item) => item.key === mobile.activeSection);
  const sectionLabel = activeItem
    ? t(activeItem.labelKey)
    : t("tripWorkspace.nav.chat");

  return (
    <header className={cn(styles.header, hidden && styles.headerHidden)}>
      <button
        type="button"
        className={styles.menuBtn}
        onClick={mobile.openNav}
        aria-label={t("tripWorkspace.nav.menu")}
        aria-expanded={mobile.navOpen}
        aria-controls="trip-workspace-navigation"
      >
        <Menu size={20} />
      </button>
      <div className={styles.headerText}>
        <p className={styles.tripName}>{trip?.name ?? t("tripWorkspace.currentTrip")}</p>
        <p className={styles.sectionName}>{sectionLabel}</p>
      </div>
    </header>
  );
}
