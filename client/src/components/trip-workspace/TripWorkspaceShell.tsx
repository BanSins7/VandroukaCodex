"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { TripWorkspaceNav } from "./TripWorkspaceNav";
import { TripMobileHeader } from "./mobile/TripMobileHeader";
import {
  TripWorkspaceMobileProvider,
  useTripWorkspaceMobile,
} from "@/contexts/TripWorkspaceMobileContext";
import { resolveActiveTripNavKey } from "./tripWorkspaceNavConfig";
import { stripLocaleFromPath } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import styles from "./TripWorkspaceShell.module.scss";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { useAccessibleOverlay } from "@/hooks/useAccessibleOverlay";

interface TripWorkspaceShellProps {
  tripId: string;
  children: ReactNode;
}

function TripWorkspaceShellInner({ tripId, children }: TripWorkspaceShellProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();
  const sidebarRef = useRef<HTMLElement>(null);
  useAccessibleOverlay({
    open: Boolean(mobile?.isMobile && mobile.navOpen),
    containerRef: sidebarRef,
    onClose: () => mobile?.closeNav(),
  });

  const normalizedPath = stripLocaleFromPath(pathname);
  const activeSection = resolveActiveTripNavKey(normalizedPath, tripId);
  const isChatSection = activeSection === "chat";

  useEffect(() => {
    mobile?.closeNav();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on route/trip change only
  }, [tripId, pathname]);

  if (!mobile) return null;

  return (
    <div className={styles.page}>
      <div className={styles.chrome}>
        <aside
          ref={sidebarRef}
          id="trip-workspace-navigation"
          className={cn(styles.tripSidebar, mobile.navOpen && styles.tripNavOpen)}
          aria-label={t("tripWorkspace.nav.label")}
          role={mobile.isMobile && mobile.navOpen ? "dialog" : undefined}
          aria-modal={mobile.isMobile && mobile.navOpen ? true : undefined}
          tabIndex={mobile.isMobile ? -1 : undefined}
          inert={mobile.isMobile && !mobile.navOpen}
        >
          <button type="button" data-responsive-nav-close className={styles.tripNavClose} aria-label={t("common.close")} onClick={mobile.closeNav}><X size={20} /></button>
          <TripWorkspaceNav tripId={tripId} onNavigate={mobile.closeNav} />
        </aside>

        <div className={styles.content}>
          <TripMobileHeader tripId={tripId} hidden={isChatSection} />
          <div className={styles.centerBody}>
            {children}
          </div>
        </div>
      </div>

      {mobile.isMobile && mobile.navOpen && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label={t("common.close")}
          onClick={mobile.closeNav}
        />
      )}

    </div>
  );
}

export function TripWorkspaceShell({ tripId, children }: TripWorkspaceShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const handleNavOpenChange = useCallback((open: boolean) => setNavOpen(open), []);

  return (
    <TripWorkspaceMobileProvider
      tripId={tripId}
      navOpen={navOpen}
      onNavOpenChange={handleNavOpenChange}
    >
      <TripWorkspaceShellInner tripId={tripId}>{children}</TripWorkspaceShellInner>
    </TripWorkspaceMobileProvider>
  );
}
