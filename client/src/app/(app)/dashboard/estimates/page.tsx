import { EstimatesScreenClient } from "@/components/screens/EstimatesScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/dashboard/estimates", "estimates.title", "estimates.subtitle");

export default function EstimatesPage() {
  return <EstimatesScreenClient />;
}
