import type { Metadata } from "next";
import { GroupsScreenClient } from "@/components/screens/GroupsScreenClient";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata(
  "/dashboard/groups",
  "Группы",
  "Планирование путешествий по Беларуси с друзьями и туристическими группами"
);

export default function GroupsPage() {
  return <GroupsScreenClient />;
}
