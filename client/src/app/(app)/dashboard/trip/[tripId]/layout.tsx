import { TripWorkspaceLayoutClient } from "@/components/trip-workspace/TripWorkspaceLayoutClient";

interface TripLayoutProps {
  children: React.ReactNode;
  params: Promise<{ tripId: string }>;
}

export default async function TripWorkspaceLayout({ children, params }: TripLayoutProps) {
  const { tripId } = await params;

  return <TripWorkspaceLayoutClient tripId={tripId}>{children}</TripWorkspaceLayoutClient>;
}
