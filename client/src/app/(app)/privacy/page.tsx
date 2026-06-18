import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { PrivacyContent } from "@/components/pages/PrivacyContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/privacy", "Политика конфиденциальности", "Политика конфиденциальности платформы Vandrouka."),
  robots: { index: false, follow: false },
};

export default function PrivacyPage() {
  return (
    <PublicLayout>
      <PrivacyContent />
    </PublicLayout>
  );
}
