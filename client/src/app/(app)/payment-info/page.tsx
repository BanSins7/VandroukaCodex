import { PublicLayout } from "@/components/PublicLayout";
import { PaymentInfoContent } from "@/components/pages/PaymentInfoContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return createCmsRequestPageMetadata(
    "/payment-info",
    "payment-info",
    "paymentInfo.title",
    "paymentInfo.subtitle",
  );
}

export default function PaymentInfoPage() {
  return (
    <PublicLayout>
      <PaymentInfoContent />
    </PublicLayout>
  );
}
