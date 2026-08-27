"use client";

import { useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";
import { AuthExperienceShell } from "@/components/auth/AuthPageShell";
import { Button } from "@/components/ui";
import { getLocaleFromPath, normalizeAppLocale, withLocale } from "@/i18n/locales";
import { useAuthStore } from "@/store/authStore";
import styles from "./RegisterShell.module.scss";

export function RegisterShell({ children }: { children: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const logout = useAuthStore((state) => state.logout);
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isGuest = useAuthStore((state) => state.isGuest);
  const user = useAuthStore((state) => state.user);
  const [loggingOut, setLoggingOut] = useState(false);

  useLayoutEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  if (!isHydrated) return <AuthFormSkeleton />;

  if (isAuthenticated && !isGuest && user) {
    const locale = getLocaleFromPath(pathname) ?? normalizeAppLocale(i18n.resolvedLanguage ?? i18n.language);

    async function startNewAccount() {
      if (loggingOut) return;
      setLoggingOut(true);
      try {
        await logout();
      } finally {
        setLoggingOut(false);
      }
    }

    return (
      <AuthExperienceShell>
        <div className={styles.sessionCard}>
          <div>
            <p className={styles.eyebrow}>{t("registration.existingSessionEyebrow")}</p>
            <h1>{t("registration.existingSessionTitle")}</h1>
            <p className={styles.description}>{t("registration.existingSessionText")}</p>
          </div>

          <div className={styles.identity}>
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>

          <div className={styles.actions}>
            <Button type="button" variant="primary" size="lg" onClick={() => router.push(withLocale("/dashboard/trips", locale))}>
              {t("registration.existingSessionAccount")}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={loggingOut} onClick={() => void startNewAccount()}>
              {loggingOut ? t("registration.existingSessionLoggingOut") : t("registration.existingSessionNewAccount")}
            </Button>
          </div>
        </div>
      </AuthExperienceShell>
    );
  }

  return children;
}
