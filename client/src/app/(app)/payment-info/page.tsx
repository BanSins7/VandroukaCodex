import { PublicLayout } from "@/components/PublicLayout";
import { PaymentInfoContent } from "@/components/pages/PaymentInfoContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createCmsRequestPageMetadata(
      "/payment-info",
      "payment-info",
      "paymentInfo.title",
      "paymentInfo.subtitle",
    )),
    robots: { index: false, follow: false },
  };
}

export default function PaymentInfoPage() {
  return (
    <PublicLayout>
      <PaymentInfoContent />
    </PublicLayout>
  );
}
