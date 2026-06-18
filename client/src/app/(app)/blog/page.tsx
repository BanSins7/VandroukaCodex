import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { BlogScreenClient } from "@/components/screens/BlogScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/blog",
  "Блог",
  "Маршруты, советы и истории о путешествиях по Беларуси."
);

export default function PublicBlogPage() {
  return (
    <PublicLayout>
      <BlogScreenClient />
    </PublicLayout>
  );
}
