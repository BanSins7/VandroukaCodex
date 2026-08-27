import { PublicLayout } from "@/components/PublicLayout";
import { CooperationContent } from "@/components/pages/CooperationContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createCmsRequestPageMetadata(
    "/cooperation",
    "cooperation",
    "cooperation.title",
    "cooperation.subtitle",
  );

export default function CooperationPage() {
  return (
    <PublicLayout>
      <CooperationContent />
    </PublicLayout>
  );
}
