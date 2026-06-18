import type { Metadata } from "next";
import { RootGate } from "@/components/RootGate";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/",
  undefined,
  "Vandrouka — AI-платформа для планирования путешествий по Беларуси. Маршруты, карта, бюджет, группы и экспорт с AI-гидом."
);

export default function RootPage() {
  return <RootGate />;
}
