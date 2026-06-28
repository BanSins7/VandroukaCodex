"use client";

import { PageTransition } from "@/components/PageTransition";
import { TripBookingView } from "@/components/trip-workspace/TripBookingView";
import { TripBudgetView } from "@/components/trip-workspace/TripBudgetView";
import { TripCalendarView } from "@/components/trip-workspace/TripCalendarView";
import { TripLocationsView } from "@/components/trip-workspace/TripLocationsView";
import { TripNotesView } from "@/components/trip-workspace/TripNotesView";
import { TripRouteView } from "@/components/trip-workspace/TripRouteView";
import { TripSettingsView } from "@/components/trip-workspace/TripSettingsView";
import { TripSectionPlaceholder } from "@/components/trip-workspace/TripSectionPlaceholder";

interface TripSectionPageClientProps {
  tripId: string;
  section: string;
}

function TripSectionContent({ tripId, section }: TripSectionPageClientProps) {
  if (section === "locations") {
    return <TripLocationsView tripId={tripId} />;
  }

  if (section === "route") {
    return <TripRouteView tripId={tripId} />;
  }

  if (section === "budget") {
    return <TripBudgetView tripId={tripId} />;
  }

  if (section === "notes") {
    return <TripNotesView tripId={tripId} />;
  }

  if (section === "calendar") {
    return <TripCalendarView tripId={tripId} />;
  }

  if (section === "booking") {
    return <TripBookingView tripId={tripId} />;
  }

  if (section === "settings") {
    return <TripSettingsView tripId={tripId} />;
  }

  return <TripSectionPlaceholder section={section} />;
}

export function TripSectionPageClient({ tripId, section }: TripSectionPageClientProps) {
  return (
    <PageTransition key={section} fullscreen>
      <TripSectionContent tripId={tripId} section={section} />
    </PageTransition>
  );
}
