import { createRequestPageMetadata } from "@/lib/seo";
import { LandingHome } from "@/landing/LandingHome";

export const generateMetadata = () => createRequestPageMetadata("/");

export default function RootPage() {
  return <LandingHome />;
}
