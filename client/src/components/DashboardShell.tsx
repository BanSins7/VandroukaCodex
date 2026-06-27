"use client";

import { useEffect } from "react";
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
  const fetchTrips = useTripsStore((s) => s.fetchTrips);

  // Шаг 1: при монтировании восстанавливаем токен и проверяем сессию
  useEffect(() => {
    checkSessionExpiry();
    initializeAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Шаг 2: после hydration — гость по умолчанию или загрузка данных
  useEffect(() => {
    if (!isHydrated) return; // ждём пока токен восстановится

    // Конструктор маршрута доступен без регистрации: если пользователь не вошёл,
    // создаём гостевую сессию вместо редиректа на /auth.
    if (!isAuthenticated) {
      loginAsGuest();
      return;
    }

    // Гостям не нужен API
    if (!isGuest) {
      fetchTrips();
    }
  }, [isHydrated, isAuthenticated, isGuest, loginAsGuest, fetchTrips]);

  // Показываем null пока не восстановили состояние авторизации
  if (!isHydrated) return null;
  if (!isAuthenticated) return null;

  if (isPersonalDashboard) {
    return <Providers>{children}</Providers>;
  }

  return (
    <Providers>
      <AppShellNext>{children}</AppShellNext>
    </Providers>
  );
}
