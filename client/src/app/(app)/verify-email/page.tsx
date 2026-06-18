import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmailClient } from "@/components/VerifyEmailClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/verify-email", "Подтверждение email", "Подтвердите email для аккаунта Vandrouka."),
  robots: { index: false, follow: false },
};

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailClient />
    </Suspense>
  );
}
