import { MockPaymentPage } from "@/components/MockPaymentPage";

export default async function BillingMockPaymentPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  return <MockPaymentPage paymentId={paymentId} />;
}
