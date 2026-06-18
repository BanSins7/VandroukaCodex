import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { AboutContent } from "@/components/pages/AboutContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/about",
  "О платформе",
  "Vandrouka - AI-платформа для планирования путешествий по Беларуси. Узнайте о миссии, команде и технологиях сервиса."
);

export default function AboutPage() {
  return (
    <PublicLayout>
      <AboutContent />
    </PublicLayout>
  );
}
