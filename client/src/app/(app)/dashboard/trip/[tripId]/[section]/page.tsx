import { redirect } from "next/navigation";
import { TripSectionPageClient } from "./TripSectionPageClient";

interface SectionPageProps {
  params: Promise<{ tripId: string; section: string }>;
}

export default async function TripSectionPage({ params }: SectionPageProps) {
  const { tripId, section } = await params;

  // Redirect old /notes links to the chat workspace root
  if (section === "notes") {
    redirect(`/dashboard/trip/${tripId}`);
  }
  if (section === "booking") {
    redirect(`/dashboard/trip/${tripId}/route`);
  }

  return <TripSectionPageClient tripId={tripId} section={section} />;
}
