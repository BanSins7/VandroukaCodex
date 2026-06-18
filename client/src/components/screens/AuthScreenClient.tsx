"use client";

import { useRouter } from "next/navigation";
import { AuthScreen } from "@/components/AuthScreen";

export function AuthScreenClient() {
  const router = useRouter();

  return <AuthScreen onLogin={() => router.replace("/dashboard/chat")} />;
}
