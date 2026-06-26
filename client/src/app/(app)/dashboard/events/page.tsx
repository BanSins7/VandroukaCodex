import type { Metadata } from "next";
import { EventsScreenClient } from "@/components/screens/EventsScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/events",
  "Календарь событий",
  "Фестивали, выставки и туристические события Беларуси"
);

export default function EventsPage() {
  return <EventsScreenClient />;
}
