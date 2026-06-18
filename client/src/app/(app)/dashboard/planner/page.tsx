import type { Metadata } from "next";
import { PlannerScreenClient } from "@/components/screens/PlannerScreenClient";

export const metadata: Metadata = { title: "Планировщик" };

export default function PlannerPage() {
  return <PlannerScreenClient />;
}
