import { DashboardEventsScreen } from "@/components/screens/DashboardEventsScreen";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/dashboard/events", "events.dashboardTitle", "events.dashboardSubtitle");

export default function DashboardEventsPage() {
  return <DashboardEventsScreen />;
}
