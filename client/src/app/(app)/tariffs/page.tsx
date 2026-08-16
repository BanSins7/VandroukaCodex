import { PublicLayout } from "@/components/PublicLayout";
import { TariffsContent } from "@/components/pages/TariffsContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createCmsRequestPageMetadata("/tariffs", "tariffs", "pricing.title", "pricing.subtitle");

export default function TariffsPage() {
  return (
    <PublicLayout>
      <TariffsContent />
    </PublicLayout>
  );
}
