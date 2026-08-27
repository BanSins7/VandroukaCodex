import { PublicLayout } from "@/components/PublicLayout";
import { FaqContent } from "@/components/pages/FaqContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createCmsRequestPageMetadata("/faq", "faq", "faqPage.title", "faqPage.subtitle");

export default function FaqPage() {
  return (
    <PublicLayout>
      <FaqContent />
    </PublicLayout>
  );
}
