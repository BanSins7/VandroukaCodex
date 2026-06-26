"use client";

import { PageTransition } from "@/components/PageTransition";
import { EventsScreen } from "@/screens/EventsScreen";

export function EventsScreenClient() {
  return (
    <PageTransition>
      <EventsScreen />
    </PageTransition>
  );
}
