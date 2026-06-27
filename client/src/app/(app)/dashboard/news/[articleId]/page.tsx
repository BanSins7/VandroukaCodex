import { PersonalSessionPage } from "@/screens/PersonalSessionPage";

export default async function DashboardNewsArticlePage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const { articleId } = await params;

  return <PersonalSessionPage initialView="news" initialArticleId={articleId} />;
}
