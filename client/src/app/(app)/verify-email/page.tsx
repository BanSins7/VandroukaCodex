import { Suspense } from "react";
import { VerifyEmailClient } from "@/components/VerifyEmailClient";
import { createRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/verify-email", "auth.verifyCodeTitle", "auth.verifyCodeSub")),
    robots: { index: false, follow: false },
  };
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailClient />
    </Suspense>
  );
}
