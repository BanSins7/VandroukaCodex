import { PublicLayout } from "@/components/PublicLayout";
import { PrivacyContent } from "@/components/pages/PrivacyContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createCmsRequestPageMetadata("/privacy", "privacy", "privacy.title", "privacy.s1Text")),
    robots: { index: false, follow: false },
  };
}

export default function PrivacyPage() {
  return (
    <PublicLayout>
      <PrivacyContent />
    </PublicLayout>
  );
}
