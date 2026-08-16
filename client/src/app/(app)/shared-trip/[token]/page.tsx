import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { SharedTripView } from "@/components/pages/SharedTripView";

export const metadata: Metadata = {
  title: "Shared trip | BELTRIP",
  robots: { index: false, follow: false, noarchive: true },
};

export default async function SharedTripPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <PublicLayout>
      <SharedTripView token={token} />
    </PublicLayout>
  );
}
