import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { TermsContent } from "@/components/pages/TermsContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/terms", "Условия использования", "Условия использования платформы Vandrouka."),
  robots: { index: false, follow: false },
};

export default function TermsPage() {
  return (
    <PublicLayout>
      <TermsContent />
    </PublicLayout>
  );
}
