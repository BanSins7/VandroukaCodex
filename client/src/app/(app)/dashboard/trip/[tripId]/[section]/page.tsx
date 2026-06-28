import { TripSectionPageClient } from "./TripSectionPageClient";

interface SectionPageProps {
  params: Promise<{ tripId: string; section: string }>;
}

export default async function TripSectionPage({ params }: SectionPageProps) {
  const { tripId, section } = await params;
  return <TripSectionPageClient tripId={tripId} section={section} />;
}
