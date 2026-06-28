"use client";

import { useLayoutEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { Loader } from "@/components/ui";

export function RegisterShell({ children }: { children: React.ReactNode }) {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const isHydrated = useAuthStore((s) => s.isHydrated);

  useLayoutEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  if (!isHydrated) {
    return <Loader fullPage ariaLabel="Загрузка" />;
  }

  return children;
}
