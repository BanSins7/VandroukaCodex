import { PublicLayout } from "@/components/PublicLayout";
import { AboutContent } from "@/components/pages/AboutContent";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/about", "aboutPage.title", "aboutPage.subtitle");

export default function AboutPage() {
  return (
    <PublicLayout>
      <AboutContent />
    </PublicLayout>
  );
}
