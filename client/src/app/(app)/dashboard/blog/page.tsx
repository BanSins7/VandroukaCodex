import type { Metadata } from "next";
import { BlogScreenClient } from "@/components/screens/BlogScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/blog",
  "Блог",
  "Маршруты, советы и истории о путешествиях по Беларуси от команды Vandrouka."
);

export default function BlogPage() {
  return <BlogScreenClient />;
}
