import { BlogScreenClient } from "@/components/screens/BlogScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/dashboard/blog", "blog.title", "blog.subtitle");

export default function BlogPage() {
  return <BlogScreenClient />;
}
