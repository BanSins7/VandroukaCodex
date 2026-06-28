"use client";

import { useLayoutEffect } from "react";
import { useAuthStore } from "@/store/authStore";

export function RegisterShell({ children }: { children: React.ReactNode }) {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const isHydrated = useAuthStore((s) => s.isHydrated);

  useLayoutEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  if (!isHydrated) {
    return (
      <div
        role="status"
        style={{
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#4f4449",
          fontSize: 14,
        }}
      >
        Загрузка…
      </div>
    );
  }

  return children;
}
