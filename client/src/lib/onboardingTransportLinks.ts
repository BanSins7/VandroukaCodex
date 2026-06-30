import {
  generateTransferBookingUrl,
  generateTransportBookingUrl,
} from "@/lib/bookingUrls";
import { getTransportRouteLabels } from "@/lib/tripTransportRoute";
import type { TransportMode, TravelDates } from "@/onboarding/onboardingTypes";

function safeDate(value: string | null | undefined): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
}

function buildGoogleRouteUrl(from: string, to: string, travelmode: "driving" | "transit" = "driving") {
  const params = new URLSearchParams({
    api: "1",
    origin: from,
    destination: to,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function buildScheduleFallbackUrl(mode: "bus" | "train", from: string, to: string, departDate?: string) {
  const query = [mode === "train" ? "train schedule" : "bus schedule", from, to, departDate]
    .filter(Boolean)
    .join(" ");
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

export function buildTransportSegmentActionUrl(
  mode: TransportMode,
  from: string,
  to: string,
  travelDates: TravelDates,
  locale: string,
): string {
  const departDate = safeDate(travelDates.departureDate ?? travelDates.startDate);
  const returnDate = safeDate(travelDates.returnDate ?? travelDates.endDate);

  if (mode === "train" || mode === "bus") {
    const route = getTransportRouteLabels(mode, from, to);
    return generateTransportBookingUrl({
      mode,
      from: route.from,
      to: route.to,
      departDate,
      returnDate,
      passengers: 1,
    }) ?? buildScheduleFallbackUrl(mode, route.from, route.to, departDate);
  }

  if (mode === "taxi") {
    return generateTransferBookingUrl({ from, to, locale }) ?? buildGoogleRouteUrl(from, to);
  }

  return buildGoogleRouteUrl(from, to, "driving");
}
