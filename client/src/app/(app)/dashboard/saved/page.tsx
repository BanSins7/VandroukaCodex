import { SavedScreenClient } from "@/components/screens/SavedScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/dashboard/saved", "savedPosts.title", "savedPosts.subtitle");

export default function SavedPage() {
  return <SavedScreenClient />;
}
