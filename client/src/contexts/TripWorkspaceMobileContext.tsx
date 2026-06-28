"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { stripLocaleFromPath } from "@/i18n/locales";
import type { TripNavKey } from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { resolveActiveTripNavKey } from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { useMobileKeyboardInset } from "@/hooks/useMobileKeyboardInset";
import { useIsMobile } from "@/hooks/useMediaQuery";

export interface TripWorkspaceMobileContextValue {
  isMobile: boolean;
  keyboardOpen: boolean;
  activeSection: TripNavKey;
  navOpen: boolean;
  moreOpen: boolean;
  openNav: () => void;
  closeNav: () => void;
  setMoreOpen: (open: boolean) => void;
}

const TripWorkspaceMobileContext = createContext<TripWorkspaceMobileContextValue | null>(null);

export function TripWorkspaceMobileProvider({
  tripId,
  navOpen,
  moreOpen,
  onNavOpenChange,
  onMoreOpenChange,
  children,
}: {
  tripId: string;
  navOpen: boolean;
  moreOpen: boolean;
  onNavOpenChange: (open: boolean) => void;
  onMoreOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const { keyboardOpen } = useMobileKeyboardInset(isMobile);

  const activeSection = useMemo(() => {
    const normalizedPath = stripLocaleFromPath(pathname);
    return resolveActiveTripNavKey(normalizedPath, tripId);
  }, [pathname, tripId]);

  const value = useMemo<TripWorkspaceMobileContextValue>(
    () => ({
      isMobile,
      keyboardOpen,
      activeSection,
      navOpen,
      moreOpen,
      openNav: () => onNavOpenChange(true),
      closeNav: () => onNavOpenChange(false),
      setMoreOpen: onMoreOpenChange,
    }),
    [isMobile, keyboardOpen, activeSection, navOpen, moreOpen, onNavOpenChange, onMoreOpenChange]
  );

  return (
    <TripWorkspaceMobileContext.Provider value={value}>{children}</TripWorkspaceMobileContext.Provider>
  );
}

export function useTripWorkspaceMobile() {
  return useContext(TripWorkspaceMobileContext);
}
