"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { stripLocaleFromPath } from "@/i18n/locales";
import { AppShellNext } from "./AppShellNext";
import { Providers } from "./Providers";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const rawPathname = (pathname || "/").replace(/\/$/, "") || "/";
  const normalizedPathname = stripLocaleFromPath(rawPathname).replace(/\/$/, "") || "/";
  const personalDashboardPrefixes = [
    "/dashboard/trips",
    "/dashboard/trip",
    "/dashboard/news",
    "/dashboard/friends",
    "/dashboard/profile",
  ];
  const matchesPersonalDashboard = (value: string) =>
    value === "/dashboard" ||
    personalDashboardPrefixes.some((prefix) => value === prefix || value.startsWith(`${prefix}/`));
  const isPersonalDashboard = matchesPersonalDashboard(normalizedPathname);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isGuest = useAuthStore((s) => s.isGuest);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const checkSessionExpiry = useAuthStore((s) => s.checkSessionExpiry);
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const loginAsGuest = useAuthStore((s) => s.loginAsGuest);
  const loginAsDevUser = useAuthStore((s) => s.loginAsDevUser);
  const fetchTrips = useTripsStore((s) => s.fetchTrips);

  useLayoutEffect(() => {
    checkSessionExpiry();
    void initializeAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!isHydrated) return;
    if (process.env.NODE_ENV === "development") {
      // Dev convenience: auto-login only when completely unauthenticated.
      // Do not override guest sessions — users must be able to reach /auth and log in.
      if (!isAuthenticated) {
        void loginAsDevUser();
      }
      return;
    }
    if (!isAuthenticated) {
      loginAsGuest();
    }
  }, [isHydrated, isAuthenticated, isGuest, loginAsGuest, loginAsDevUser]);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || isGuest) return;
    void fetchTrips();
  }, [isHydrated, isAuthenticated, isGuest, fetchTrips]);

  if (!isHydrated) {
    return (
      <div
        role="status"
        style={{
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#4f4449",
          fontSize: 14,
        }}
      >
        Загрузка…
      </div>
    );
  }

  if (isPersonalDashboard) {
    return <Providers>{children}</Providers>;
  }

  return (
    <Providers>
      <AppShellNext>{children}</AppShellNext>
    </Providers>
  );
}
