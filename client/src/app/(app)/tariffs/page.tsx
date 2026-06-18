import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { TariffsContent } from "@/components/pages/TariffsContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/tariffs",
  "Тарифы",
  "Выберите тариф Vandrouka: бесплатный план, Paid с безлимитом или Escort с персональным менеджером."
);

export default function TariffsPage() {
  return (
    <PublicLayout>
      <TariffsContent />
    </PublicLayout>
  );
}
