"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { AuthScreen } from "@/components/AuthScreen";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";

function AuthScreenInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;
  const redirect = searchParams.get("redirect");

  const handleLogin = () => {
    const target = redirect?.startsWith("/") ? redirect : "/dashboard/chat";
    router.replace(withLocale(target, locale));
  };

  return <AuthScreen onLogin={handleLogin} />;
}

export function AuthScreenClient() {
  return (
    <Suspense fallback={null}>
      <AuthScreenInner />
    </Suspense>
  );
}
