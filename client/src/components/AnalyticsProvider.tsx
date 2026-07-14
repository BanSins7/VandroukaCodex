"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuthStore } from "@/store/authStore";
import { analyticsIdentify, analyticsReset, analyticsTrack, startAnalytics } from "@/analytics/posthog-client";
import { firstTouchSource, safePathname } from "@/analytics/privacy";

const CONSENT_KEY = "vandrouka.cookie-consent";
function hasConsent() { return typeof window !== "undefined" && localStorage.getItem(CONSENT_KEY) === "accepted"; }

export function AnalyticsProvider() {
  const pathname = usePathname() || "/";
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const previous = useRef<string | null>(null);
  const [consentVersion, setConsentVersion] = useState(0);
  useEffect(() => {
    const sync = () => { if (hasConsent()) void startAnalytics(); else analyticsReset(); setConsentVersion((value) => value + 1); };
    sync(); window.addEventListener("vandrouka:cookie-consent", sync); return () => window.removeEventListener("vandrouka:cookie-consent", sync);
  }, []);
  useEffect(() => {
    if (!hasConsent() || previous.current === pathname || /\/(admin|reset-password|verify-email|auth\/callback)(\/|$)/.test(pathname)) return;
    previous.current = pathname;
    const safePath = safePathname(pathname); const locale = document.documentElement.lang || "ru";
    if (safePath === "/" || /^\/(ru|en|be|zh)$/.test(safePath)) analyticsTrack("landing_page_viewed", { locale, acquisition_source: firstTouchSource() });
    else if (/\/(tariffs|pricing)$/.test(safePath)) analyticsTrack("pricing_viewed", { locale });
    else analyticsTrack("page_viewed", { pathname: safePath, locale });
  }, [pathname, consentVersion]);
  useEffect(() => {
    if (!hasConsent()) return;
    if (isAuthenticated && user && !user.isGuest) analyticsIdentify(user.id, { locale: document.documentElement.lang || "ru", onboarding_status: user.profileComplete ? "completed" : "in_progress" });
    else analyticsReset();
  }, [isAuthenticated, user, consentVersion]);
  return null;
}
