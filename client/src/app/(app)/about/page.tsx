import { PublicLayout } from "@/components/PublicLayout";
import { AboutContent } from "@/components/pages/AboutContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createCmsRequestPageMetadata("/about", "about", "aboutPage.title", "aboutPage.subtitle");

export default function AboutPage() {
  return (
    <PublicLayout>
      <AboutContent />
    </PublicLayout>
  );
}
