import { createRequestPageMetadata } from "@/lib/seo";
import { LandingEvents } from "@/landing/LandingEvents";

export const generateMetadata = () =>
  createRequestPageMetadata("/events", "events.allTitle");

export default function EventsPage() {
  return <LandingEvents />;
}
