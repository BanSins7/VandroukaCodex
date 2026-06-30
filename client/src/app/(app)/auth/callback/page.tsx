"use client";

import { useEffect, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "react-i18next";
import { AuthExperienceShell, authPageStyles } from "@/components/auth/AuthPageShell";
import { AuthFormSkeleton } from "@/components/auth/AuthFormSkeleton";
import { Loader } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import { postAuthPath, safePostAuthRedirect } from "@/lib/postAuthRedirect";

function OAuthCallbackInner() {
  const { t } = useTranslation();
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);
  const redirect = safePostAuthRedirect(searchParams.get("redirect"));

  useEffect(() => {
    if (status === "loading") return;

    if (status === "authenticated" && session?.vandrouka) {
      loginWithOAuth(session.vandrouka);
      void (async () => {
        await useProfileStore.getState().loadRemoteProfile();
        await useAuthStore.getState().refreshUser();
        const path = postAuthPath(useAuthStore.getState().user, redirect);
        router.replace(path);
      })();
    } else if (status === "unauthenticated" || (status === "authenticated" && !session?.vandrouka)) {
      router.replace("/auth?error=oauth");
    }
  }, [status, session, loginWithOAuth, router, redirect]);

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
