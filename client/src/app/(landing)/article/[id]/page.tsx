import { LandingArticleDetail } from "@/landing/LandingArticleDetail";

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LandingArticleDetail id={id} />;
}
