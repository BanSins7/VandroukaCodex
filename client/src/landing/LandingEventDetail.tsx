"use client";

import EventDetail from "./pages/EventDetail";
import { LandingFrame } from "./LandingFrame";

export function LandingEventDetail({ id }: { id: string }) {
  return (
    <LandingFrame>
      <EventDetail id={id} />
    </LandingFrame>
  );
}
