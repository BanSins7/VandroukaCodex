import { PublicLayout } from "@/components/PublicLayout";
import { ContactsContent } from "@/components/pages/ContactsContent";
import { createCmsRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createCmsRequestPageMetadata("/contacts", "contacts", "contacts.title", "contacts.subtitle");

export default function ContactsPage() {
  return (
    <PublicLayout>
      <ContactsContent />
    </PublicLayout>
  );
}
