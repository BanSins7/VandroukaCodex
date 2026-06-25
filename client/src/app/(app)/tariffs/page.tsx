import type { Metadata } from "next";
import { PublicLayout } from "@/components/PublicLayout";
import { TariffsContent } from "@/components/pages/TariffsContent";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/tariffs",
  "Тарифы",
  "Выберите тариф Vandrouka: бесплатный план или Paid с безлимитом."
);

export default function TariffsPage() {
  return (
    <PublicLayout>
      <TariffsContent />
    </PublicLayout>
  );
}
