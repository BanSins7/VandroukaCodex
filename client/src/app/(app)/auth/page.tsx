import type { Metadata } from "next";
import { AuthScreenClient } from "@/components/screens/AuthScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = {
  ...createPageMetadata("/auth", "Вход", "Войдите в Vandrouka для планирования путешествий по Беларуси."),
  robots: { index: false, follow: true },
};

export default function AuthPage() {
  return <AuthScreenClient />;
}
