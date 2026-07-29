import { PublicLayout } from "@/components/PublicLayout";
import { CatalogScreenClient } from "@/components/screens/CatalogScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/catalog", "catalog.title", "catalog.subtitle");

export default function CatalogPage() {
  return (
    <PublicLayout>
      <CatalogScreenClient />
    </PublicLayout>
  );
}
