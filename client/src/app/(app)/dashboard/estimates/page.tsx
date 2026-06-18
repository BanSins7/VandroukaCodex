import type { Metadata } from "next";
import { EstimatesScreenClient } from "@/components/screens/EstimatesScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/estimates",
  "Смета",
  "Расчёт и управление бюджетом путешествия по Беларуси"
);

export default function EstimatesPage() {
  return <EstimatesScreenClient />;
}
