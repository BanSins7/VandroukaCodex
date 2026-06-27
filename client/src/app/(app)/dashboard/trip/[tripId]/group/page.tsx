import TripGroupPageClient from "./TripGroupPageClient";

interface TripGroupPageProps {
  params: Promise<{ tripId: string }>;
}

export default async function TripGroupPage({ params }: TripGroupPageProps) {
  const { tripId } = await params;
  return <TripGroupPageClient tripId={tripId} />;
}
