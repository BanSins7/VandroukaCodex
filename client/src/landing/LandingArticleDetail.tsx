"use client";

import ArticleDetail from "./pages/ArticleDetail";
import { LandingFrame } from "./LandingFrame";

export function LandingArticleDetail({ id }: { id: string }) {
  return (
    <LandingFrame>
      <ArticleDetail id={id} />
    </LandingFrame>
  );
}
