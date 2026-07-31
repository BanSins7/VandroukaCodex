import { PublicLayout } from "@/components/PublicLayout";
import { GuestPlannerImportClient } from "@/components/guest-planner/GuestPlannerImportClient";
import { createRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/planner/import", "guestPlanner.import.title", "guestPlanner.import.text")),
    robots: { index: false, follow: false },
  };
}

export default function GuestPlannerImportPage() {
  return <PublicLayout><GuestPlannerImportClient /></PublicLayout>;
}
