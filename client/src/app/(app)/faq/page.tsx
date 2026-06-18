import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { FaqContent } from "@/components/pages/FaqContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/faq",
  "Частые вопросы",
  "Ответы на часто задаваемые вопросы о Vandrouka — маршруты, тарифы, регистрация и оплата."
);

export default function FaqPage() {
  return (
    <PublicLayout>
      <FaqContent />
    </PublicLayout>
  );
}
