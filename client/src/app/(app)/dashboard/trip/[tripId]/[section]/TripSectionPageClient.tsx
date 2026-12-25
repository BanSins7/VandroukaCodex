"use client";

import dynamic from "next/dynamic";
import { PageTransition } from "@/components/PageTransition";
import { TripSectionPlaceholder } from "@/components/trip-workspace/TripSectionPlaceholder";

// Every section is a separate chunk: opening the budget does not download the
// route editor. The server still renders the open section.
const TripBudgetView = dynamic(() =>
  import("@/components/trip-workspace/TripBudgetView").then((module) => module.TripBudgetView),
);
const TripCalendarView = dynamic(() =>
  import("@/components/trip-workspace/TripCalendarView").then((module) => module.TripCalendarView),
);
const TripLocationsView = dynamic(() =>
  import("@/components/trip-workspace/TripLocationsView").then((module) => module.TripLocationsView),
);
const TripRouteView = dynamic(() =>
  import("@/components/trip-workspace/TripRouteView").then((module) => module.TripRouteView),
);
const TripSettingsView = dynamic(() =>
  import("@/components/trip-workspace/TripSettingsView").then((module) => module.TripSettingsView),
);
const TripAssistantView = dynamic(() =>
  import("@/components/trip-workspace/TripAssistantView").then((module) => module.TripAssistantView),
);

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

  if (section === "calendar") {
    return <TripCalendarView tripId={tripId} />;
  }

  if (section === "assistant") {
    return <TripAssistantView tripId={tripId} />;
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
