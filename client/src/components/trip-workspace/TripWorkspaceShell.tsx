"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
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

interface TripWorkspaceShellProps {
  tripId: string;
  children: ReactNode;
}

function TripWorkspaceShellInner({ tripId, children }: TripWorkspaceShellProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();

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
        <aside className={cn(styles.tripSidebar, mobile.navOpen && styles.tripNavOpen)}>
          <TripWorkspaceNav tripId={tripId} onNavigate={mobile.closeNav} />
        </aside>

        <div className={styles.content}>
          <TripMobileHeader tripId={tripId} hidden={isChatSection} />
          <div className={styles.centerBody}>
            {children}
          </div>
        </div>
      </div>

      {mobile.navOpen && (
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
