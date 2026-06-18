"use client";

import { PlannerScreen } from "@/screens/PlannerScreen";
import { PageTransition } from "@/components/PageTransition";

export function PlannerScreenClient() {
  return (
    <PageTransition>
      <PlannerScreen />
    </PageTransition>
  );
}
