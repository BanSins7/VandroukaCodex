import { PublicLayout } from "@/components/PublicLayout";
import { ContactsContent } from "@/components/pages/ContactsContent";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/contacts", "contacts.title", "contacts.subtitle");

export default function ContactsPage() {
  return (
    <PublicLayout>
      <ContactsContent />
    </PublicLayout>
  );
}
