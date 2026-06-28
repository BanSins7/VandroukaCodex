"use client";

import { useEffect, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { useProfileStore } from "@/store/profileStore";
import { postAuthPath } from "@/lib/postAuthRedirect";

function OAuthCallbackInner() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);
  const redirect = searchParams.get("redirect");

  useEffect(() => {
    if (status === "loading") return;

    if (status === "authenticated" && session?.vandrouka) {
      loginWithOAuth(session.vandrouka);
      void (async () => {
        await useProfileStore.getState().loadRemoteProfile();
        await useAuthStore.getState().refreshUser();
        const path = redirect || postAuthPath(useAuthStore.getState().user);
        router.replace(path);
      })();
    } else if (status === "unauthenticated" || (status === "authenticated" && !session?.vandrouka)) {
      router.replace("/auth?error=oauth");
    }
  }, [status, session, loginWithOAuth, router, redirect]);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh" }}>
      <p>Входим...</p>
    </div>
  );
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={null}>
      <OAuthCallbackInner />
    </Suspense>
  );
}
