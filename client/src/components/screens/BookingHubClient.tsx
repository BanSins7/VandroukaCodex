"use client";

import { BookingHub } from "@/components/BookingHub";
import { PageTransition } from "@/components/PageTransition";

export function BookingHubClient() {
  return (
    <PageTransition>
      <BookingHub />
    </PageTransition>
  );
}
