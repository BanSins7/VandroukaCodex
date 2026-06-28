"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { stripLocaleFromPath } from "@/i18n/locales";
import { needsProfileSetup } from "@/lib/postAuthRedirect";
import { useAuthStore } from "@/store/authStore";

const OPEN_PATHS = ["/auth", "/register", "/"];

function isOpenPath(path: string) {
  return OPEN_PATHS.some((open) => path === open || path.startsWith(`${open}/`));
}

export function ProfileGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isGuest = useAuthStore((s) => s.isGuest);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (!isHydrated) return;
    const normalized = stripLocaleFromPath(pathname || "/").replace(/\/$/, "") || "/";
    if (isOpenPath(normalized)) return;
    if (isAuthenticated && !isGuest && needsProfileSetup(user)) {
      router.replace("/register");
    }
  }, [isHydrated, isAuthenticated, isGuest, user, pathname, router]);

  return children;
}
