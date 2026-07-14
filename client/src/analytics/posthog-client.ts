"use client";

import type { AnalyticsEventMap, AnalyticsEventName, AnalyticsUserProperties } from "./events";
import { safeUrl, sanitizeAnalyticsProperties } from "./privacy";

type Client = typeof import("posthog-js").default;
let client: Client | null = null;
let initializing: Promise<Client | null> | null = null;
const CONSENT_KEY = "vandrouka.cookie-consent";

function enabled() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_POSTHOG_ENABLED === "true" &&
    Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY) && typeof window !== "undefined" && localStorage.getItem(CONSENT_KEY) === "accepted";
}
export async function startAnalytics(): Promise<Client | null> {
  if (!enabled()) return null;
  if (client) return client;
  if (initializing) return initializing;
  initializing = import("posthog-js").then(({ default: posthog }) => {
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
      capture_pageview: false, capture_pageleave: false, autocapture: false, rageclick: false,
      disable_session_recording: true, mask_all_text: true, mask_all_element_attributes: true,
      mask_personal_data_properties: true, custom_personal_data_properties: ["email", "phone", "name"],
      property_denylist: ["$current_url", "$initial_current_url", "$session_entry_url"],
      before_send: (event) => {
        if (!event) return null;
        event.properties = sanitizeAnalyticsProperties(event.properties as Record<string, unknown>);
        for (const key of ["$current_url", "$initial_current_url", "$session_entry_url", "$referrer"]) if (key in event.properties) event.properties[key] = safeUrl(event.properties[key]) as never;
        return event;
      },
    });
    client = posthog;
    return client;
  }).catch(() => null);
  return initializing;
}
export function analyticsTrack<Name extends AnalyticsEventName>(name: Name, properties: AnalyticsEventMap[Name]) { void startAnalytics().then((posthog) => posthog?.capture(name, sanitizeAnalyticsProperties(properties))); }
export function analyticsIdentify(id: string, properties: AnalyticsUserProperties) { void startAnalytics().then((posthog) => posthog?.identify(id, sanitizeAnalyticsProperties(properties))); }
export function analyticsReset() { client?.reset(); }
