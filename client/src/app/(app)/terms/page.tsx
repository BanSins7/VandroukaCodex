import { PublicLayout } from "@/components/PublicLayout";
import { TermsContent } from "@/components/pages/TermsContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createCmsRequestPageMetadata("/terms", "terms", "terms.title", "terms.s1Text")),
    robots: { index: false, follow: false },
  };
}

export default function TermsPage() {
  return (
    <PublicLayout>
      <TermsContent />
    </PublicLayout>
  );
}
