import type { Metadata } from "next";
import { BookingHubClient } from "@/components/screens/BookingHubClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/booking",
  "Бронирование",
  "Бронирование отелей, билетов и экскурсий по Беларуси"
);

export default function BookingPage() {
  return <BookingHubClient />;
}
