import { PublicLayout } from "@/components/PublicLayout";
import { GuestPlannerClient } from "@/components/guest-planner/GuestPlannerClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () => createRequestPageMetadata("/planner", "guestPlanner.title", "guestPlanner.subtitle");

export default function GuestPlannerPage() {
  return <PublicLayout><GuestPlannerClient /></PublicLayout>;
}
