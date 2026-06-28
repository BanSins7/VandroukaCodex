"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TripWorkspaceNav } from "./TripWorkspaceNav";
import { TripMobileHeader } from "./mobile/TripMobileHeader";
import { TripMobileTabbar } from "./mobile/TripMobileTabbar";
import { TripMobileMoreSheet } from "./mobile/TripMobileMoreSheet";
import {
  TripWorkspaceMobileProvider,
  useTripWorkspaceMobile,
} from "@/contexts/TripWorkspaceMobileContext";
import { resolveActiveTripNavKey } from "./tripWorkspaceNavConfig";
import { stripLocaleFromPath } from "@/i18n/locales";
import { cn } from "@/lib/utils";
import layoutStyles from "@/components/screens/GroupsScreen.module.scss";
import messengerStyles from "@/components/groups/GroupMessenger.module.scss";
import styles from "./TripWorkspaceShell.module.scss";

interface TripWorkspaceShellProps {
  tripId: string;
  children: ReactNode;
}

function TripWorkspaceShellInner({ tripId, children }: TripWorkspaceShellProps) {
  const pathname = usePathname();
  const mobile = useTripWorkspaceMobile();

  const normalizedPath = stripLocaleFromPath(pathname);
  const activeSection = resolveActiveTripNavKey(normalizedPath, tripId);
  const isChatSection = activeSection === "chat";

  useEffect(() => {
    mobile?.closeNav();
    mobile?.setMoreOpen(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset on route/trip change only
  }, [tripId, pathname]);

  if (!mobile) return null;

  return (
    <>
      <div className={cn(layoutStyles.messengerLayout, styles.tripRoot)} data-trip-root="">
        <aside className={cn(styles.tripSidebar, mobile.navOpen && styles.tripNavOpen)}>
          <TripWorkspaceNav tripId={tripId} onNavigate={mobile.closeNav} />
        </aside>

        <div className={messengerStyles.messenger}>
          <TripMobileHeader tripId={tripId} hidden={isChatSection} />
          <div
            className={cn(
              styles.centerBody,
              mobile.isMobile && mobile.keyboardOpen && styles.centerBodyKeyboard
            )}
          >
            {children}
          </div>
        </div>
      </div>

      {mobile.navOpen && (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close"
          onClick={mobile.closeNav}
        />
      )}

      <TripMobileTabbar tripId={tripId} />
      <TripMobileMoreSheet tripId={tripId} />
    </>
  );
}

export function TripWorkspaceShell({ tripId, children }: TripWorkspaceShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const handleNavOpenChange = useCallback((open: boolean) => setNavOpen(open), []);
  const handleMoreOpenChange = useCallback((open: boolean) => setMoreOpen(open), []);

  return (
    <TripWorkspaceMobileProvider
      tripId={tripId}
      navOpen={navOpen}
      moreOpen={moreOpen}
      onNavOpenChange={handleNavOpenChange}
      onMoreOpenChange={handleMoreOpenChange}
    >
      <TripWorkspaceShellInner tripId={tripId}>{children}</TripWorkspaceShellInner>
    </TripWorkspaceMobileProvider>
  );
}
