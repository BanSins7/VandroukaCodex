import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { CatalogScreenClient } from "@/components/screens/CatalogScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/catalog",
  "Каталог достопримечательностей",
  "Лучшие достопримечательности Беларуси: замки, дворцы, природные парки, музеи и другие интересные места."
);

export default function CatalogPage() {
  return (
    <PublicLayout>
      <CatalogScreenClient />
    </PublicLayout>
  );
}
