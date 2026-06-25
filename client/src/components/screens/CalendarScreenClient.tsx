"use client";

import { CalendarScreen } from "@/screens/CalendarScreen";
import { PageTransition } from "@/components/PageTransition";

export function CalendarScreenClient() {
  return (
    <PageTransition>
      <CalendarScreen />
    </PageTransition>
  );
}
