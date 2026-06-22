import type { Metadata } from "next";
import { SubscriptionScreenClient } from "@/components/screens/SubscriptionScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/subscription",
  "Подписка",
  "Выберите тарифный план Vandrouka"
);

export default function SubscriptionPage() {
  return <SubscriptionScreenClient />;
}
