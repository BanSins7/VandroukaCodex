import { PublicLayout } from "@/components/PublicLayout";
import { CooperationContent } from "@/components/pages/CooperationContent";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/cooperation", "cooperation.title", "cooperation.subtitle");

export default function CooperationPage() {
  return (
    <PublicLayout>
      <CooperationContent />
    </PublicLayout>
  );
}
