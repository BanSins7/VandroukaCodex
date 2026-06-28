import { TripChatView } from "@/components/trip-workspace/TripChatView";

interface TripPageProps {
  params: Promise<{ tripId: string }>;
}

export default async function TripWorkspacePage({ params }: TripPageProps) {
  const { tripId } = await params;
  return <TripChatView tripId={tripId} />;
}
