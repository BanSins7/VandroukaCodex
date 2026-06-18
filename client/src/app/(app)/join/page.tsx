import type { Metadata } from "next";
import { Suspense } from "react";
import { JoinTripClient } from "@/components/JoinTripClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/join", "Принять приглашение", "Присоединитесь к совместному путешествию в Vandrouka."),
  robots: { index: false, follow: false },
};

export default function JoinPage() {
  return (
    <Suspense>
      <JoinTripClient />
    </Suspense>
  );
}
