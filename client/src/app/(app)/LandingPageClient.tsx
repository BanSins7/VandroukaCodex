"use client";

import { useRouter } from "next/navigation";
import { LandingPage } from "@/components/LandingPage";

export function LandingPageClient() {
  const router = useRouter();
  return (
    <LandingPage
      onGetStarted={() => router.push("/dashboard")}
      onLogin={() => router.push("/auth")}
    />
  );
}