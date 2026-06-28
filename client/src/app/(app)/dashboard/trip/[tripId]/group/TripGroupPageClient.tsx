"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DEFAULT_LOCALE, getLocaleFromPath, withLocale } from "@/i18n/locales";

export default function TripGroupPageClient({ tripId }: { tripId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = getLocaleFromPath(pathname) ?? DEFAULT_LOCALE;

  useEffect(() => {
    router.replace(withLocale(`/dashboard/trip/${tripId}?participants=1`, locale));
  }, [router, tripId, locale]);

  return null;
}
