import { PublicLayout } from "@/components/PublicLayout";
import { TariffsContent } from "@/components/pages/TariffsContent";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/tariffs", "pricing.title", "pricing.subtitle");

export default function TariffsPage() {
  return (
    <PublicLayout>
      <TariffsContent />
    </PublicLayout>
  );
}
