"use client";

import { useEffect, useLayoutEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { useTripsStore } from "@/store/tripsStore";
import { stripLocaleFromPath } from "@/i18n/locales";
import { AppShellNext } from "./AppShellNext";
import { ProfileGate } from "./ProfileGate";
import { Providers } from "./Providers";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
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
  const loginAsDevUser = useAuthStore((s) => s.loginAsDevUser);
  const fetchTrips = useTripsStore((s) => s.fetchTrips);

  useLayoutEffect(() => {
    checkSessionExpiry();
    void initializeAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!isHydrated) return;
    const normalized = stripLocaleFromPath(pathname || "/").replace(/\/$/, "") || "/";
    const isRegisterRoute = normalized === "/register" || normalized.startsWith("/register/");
    if (process.env.NODE_ENV === "development") {
      if (!isAuthenticated && !isRegisterRoute) {
        void loginAsDevUser();
      }
      return;
    }
    if (!isAuthenticated && !isRegisterRoute && normalized.startsWith("/dashboard")) {
      router.replace("/auth");
    }
  }, [isHydrated, isAuthenticated, isGuest, loginAsDevUser, pathname, router]);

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
    return (
      <Providers>
        <ProfileGate>{children}</ProfileGate>
      </Providers>
    );
  }

  return (
    <Providers>
      <ProfileGate>
        <AppShellNext>{children}</AppShellNext>
      </ProfileGate>
    </Providers>
  );
}
