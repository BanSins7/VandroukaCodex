"use client";

import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";
import { Loader } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";
import { track as trackAnalytics } from "@/analytics";

function OAuthCallbackInner() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);
  const redirect = safePostAuthRedirect(searchParams.get("redirect"));

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/auth/oauth-session", {
          credentials: "include",
          signal: controller.signal,
        });
        const vandrouka = await response.json().catch(() => null);
        if (!response.ok || !vandrouka?.accessToken || !vandrouka?.refreshToken || !vandrouka?.user) {
          throw new Error("OAuth session exchange failed");
        }
        loginWithOAuth(vandrouka);
        trackAnalytics("login_completed", { method: "google" });
        const path = postAuthPath(useAuthStore.getState().user, redirect);
        router.replace(path);
        void Promise.allSettled([
          useProfileStore.getState().loadRemoteProfile(),
          useAuthStore.getState().refreshUser(),
        ]);
      } catch {
        if (!controller.signal.aborted) router.replace("/auth?error=oauth");
      }
    })();
    return () => controller.abort();
  }, [loginWithOAuth, router, redirect]);

  return (
    <AuthExperienceShell>
      <div className={authPageStyles.centered}>
        <Loader size="lg" />
        <h1 className={authPageStyles.heading}>{t("auth.oauthLoading")}</h1>
      </div>
    </AuthExperienceShell>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<AuthFormSkeleton />}>
      <OAuthCallbackInner />
    </Suspense>
  );
}
