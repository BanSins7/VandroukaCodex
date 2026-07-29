import { PublicLayout } from "@/components/PublicLayout";
import { FaqContent } from "@/components/pages/FaqContent";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/faq", "faqPage.title", "faqPage.subtitle");

export default function FaqPage() {
  return (
    <PublicLayout>
      <FaqContent />
    </PublicLayout>
  );
}
