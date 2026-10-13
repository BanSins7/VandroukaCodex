"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { stripLocaleFromPath } from "@/i18n/locales";
import type { TripNavKey } from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { resolveActiveTripNavKey } from "@/components/trip-workspace/tripWorkspaceNavConfig";
import { useMobileKeyboardInset } from "@/hooks/useMobileKeyboardInset";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export interface TripWorkspaceMobileContextValue {
  isMobile: boolean;
  keyboardOpen: boolean;
  activeSection: TripNavKey;
  navOpen: boolean;
  openNav: () => void;
  closeNav: () => void;
}

const TripWorkspaceMobileContext = createContext<TripWorkspaceMobileContextValue | null>(null);

export function TripWorkspaceMobileProvider({
  tripId,
  navOpen,
  onNavOpenChange,
  children,
}: {
  tripId: string;
  navOpen: boolean;
  onNavOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // Compact trip workspace follows the platform breakpoint through 1024px.
  const isMobile = useMediaQuery("(max-width: 1024px)");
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
      openNav: () => onNavOpenChange(true),
      closeNav: () => onNavOpenChange(false),
    }),
    [isMobile, keyboardOpen, activeSection, navOpen, onNavOpenChange]
  );

  return (
    <TripWorkspaceMobileContext.Provider value={value}>{children}</TripWorkspaceMobileContext.Provider>
  );
}

export function useTripWorkspaceMobile() {
  return useContext(TripWorkspaceMobileContext);
}
