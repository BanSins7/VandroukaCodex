import { Suspense } from "react";
import { JoinTripClient } from "@/components/JoinTripClient";
import { createRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/join", "join.groupTripsTag", "join.visualSub")),
    robots: { index: false, follow: false },
  };
}

export default function JoinPage() {
  return (
    <Suspense>
      <JoinTripClient />
    </Suspense>
  );
}
