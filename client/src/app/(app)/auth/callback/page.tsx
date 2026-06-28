"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";

// Landing page after OAuth redirect.
// Reads the Vandrouka tokens from the Auth.js session and hydrates the Zustand store.
export default function OAuthCallbackPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const loginWithOAuth = useAuthStore((s) => s.loginWithOAuth);

  useEffect(() => {
    if (status === "loading") return;

    if (status === "authenticated" && session?.vandrouka) {
      loginWithOAuth(session.vandrouka);
      router.replace("/dashboard/trips");
    } else if (status === "unauthenticated" || (status === "authenticated" && !session?.vandrouka)) {
      router.replace("/auth?error=oauth");
    }
  }, [status, session, loginWithOAuth, router]);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100vh" }}>
      <p>Входим...</p>
    </div>
  );
}
