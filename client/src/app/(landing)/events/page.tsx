import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";
import { LandingEvents } from "@/landing/LandingEvents";

export const metadata: Metadata = createPageMetadata("/events");

export default function EventsPage() {
  return <LandingEvents />;
}
