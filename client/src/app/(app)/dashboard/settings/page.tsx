import type { Metadata } from "next";
import { SettingsScreenClient } from "@/components/screens/SettingsScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/settings",
  "Настройки",
  "Настройки аккаунта, темы и уведомлений в Vandrouka"
);

export default function SettingsPage() {
  return <SettingsScreenClient />;
}
