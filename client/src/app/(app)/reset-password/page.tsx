import { Suspense } from "react";
import { ResetPasswordClient } from "@/components/ResetPasswordClient";
import { createRequestPageMetadata } from "@/lib/seo";

export async function generateMetadata() {
  return {
    ...(await createRequestPageMetadata("/reset-password", "auth.resetNewTitle", "auth.resetNewSub")),
    robots: { index: false, follow: false },
  };
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordClient />
    </Suspense>
  );
}
