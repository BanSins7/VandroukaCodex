"use client";

import { EstimatesScreen } from "@/screens/EstimatesScreen";
import { PageTransition } from "@/components/PageTransition";

export function EstimatesScreenClient() {
  return (
    <PageTransition>
      <EstimatesScreen />
    </PageTransition>
  );
}
