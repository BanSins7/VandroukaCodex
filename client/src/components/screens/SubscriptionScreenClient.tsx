"use client";

import { SubscriptionScreen } from "@/screens/SubscriptionScreen";
import { PageTransition } from "@/components/PageTransition";

export function SubscriptionScreenClient() {
  return (
    <PageTransition>
      <SubscriptionScreen />
    </PageTransition>
  );
}
