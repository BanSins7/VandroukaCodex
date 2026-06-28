"use client";

import dynamic from "next/dynamic";
import { PageTransition } from "@/components/PageTransition";

const EstimatesScreen = dynamic(
  () => import("@/screens/EstimatesScreen").then((m) => ({ default: m.EstimatesScreen })),
  { ssr: false }
);

export function EstimatesScreenClient() {
  return (
    <PageTransition>
      <EstimatesScreen />
    </PageTransition>
  );
}
