import { PublicLayout } from "@/components/PublicLayout";
import { PaymentInfoContent } from "@/components/pages/PaymentInfoContent";

export const metadata = {
  title: "BELTRIP",
  robots: { index: false, follow: false },
};

export default function PaymentInfoPage() {
  return (
    <PublicLayout>
      <PaymentInfoContent />
    </PublicLayout>
  );
}
