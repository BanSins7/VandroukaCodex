import type { Metadata } from "next";
import { CalendarScreenClient } from "@/components/screens/CalendarScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/calendar",
  "Календарь событий",
  "Календарь мероприятий и событий Минска: концерты, выставки, фестивали, театр и экскурсии"
);

export default function CalendarPage() {
  return <CalendarScreenClient />;
}
