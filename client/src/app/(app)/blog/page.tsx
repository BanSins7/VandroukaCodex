import { PublicLayout } from "@/components/PublicLayout";
import { BlogScreenClient } from "@/components/screens/BlogScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/blog", "blog.title", "blog.subtitle");

export default function PublicBlogPage() {
  return (
    <PublicLayout>
      <BlogScreenClient />
    </PublicLayout>
  );
}
