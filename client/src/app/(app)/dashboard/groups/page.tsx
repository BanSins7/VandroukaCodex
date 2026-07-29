import { GroupsScreenClient } from "@/components/screens/GroupsScreenClient";
import { createRequestPageMetadata } from "@/lib/seo";

export const generateMetadata = () =>
  createRequestPageMetadata("/dashboard/groups", "groups.title", "groups.subtitle");

export default function GroupsPage() {
  return <GroupsScreenClient />;
}
