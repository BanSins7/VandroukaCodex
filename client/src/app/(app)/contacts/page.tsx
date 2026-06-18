import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { ContactsContent } from "@/components/pages/ContactsContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/contacts",
  "Контакты",
  "Свяжитесь с командой Vandrouka — задайте вопрос или оставьте отзыв."
);

export default function ContactsPage() {
  return (
    <PublicLayout>
      <ContactsContent />
    </PublicLayout>
  );
}
