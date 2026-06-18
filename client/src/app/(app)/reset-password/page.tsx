import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordClient } from "@/components/ResetPasswordClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/reset-password", "Сброс пароля", "Восстановите доступ к аккаунту Vandrouka."),
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordClient />
    </Suspense>
  );
}
