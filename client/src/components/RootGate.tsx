"use client";

import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { LandingPage } from "./LandingPage";
import { Providers } from "./Providers";

export function RootGate() {
  const { loginAsGuest } = useAuthStore();
  const router = useRouter();

  const handleGetStarted = () => {
    loginAsGuest();
    router.push("/dashboard/chat");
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
