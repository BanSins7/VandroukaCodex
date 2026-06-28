"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { LandingPage } from "./LandingPage";
import { Providers } from "./Providers";

export function RootGate() {
  const { isAuthenticated, loginAsGuest } = useAuthStore();
  const router = useRouter();

  const handleGetStarted = () => {
    loginAsGuest();
    router.push("/dashboard/trips");
  };

  return (
    <Providers>
      <LandingPage
        onGetStarted={handleGetStarted}
        onLogin={() => router.push("/auth")}
      />
    </Providers>
  );
}
