import type { Metadata } from "next";
import { SavedScreenClient } from "@/components/screens/SavedScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/saved",
  "Сохранённое",
  "Статьи и материалы, которые вы отложили для чтения."
);

export default function SavedPage() {
  return <SavedScreenClient />;
}
