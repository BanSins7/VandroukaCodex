import { LandingArticleDetail } from "@/landing/LandingArticleDetail";
import { articles } from "@/landing/data/articles";
import { localizeArticle } from "@/i18n/publicContent";
import { createPageMetadata, requestAppLocale } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locale = await requestAppLocale();
  const source = articles.find((article) => article.id === id);
  const article = source ? localizeArticle(source, locale) : null;
  return createPageMetadata(
    `/article/${id}`,
    article?.title,
    article?.content.find((block) => block.type === "paragraph")?.text,
    locale,
  );
}

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LandingArticleDetail id={id} />;
}
