"use client";

import type { CmsPage } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

export function DynamicCmsPage({ page }: { page: CmsPage }) {
  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1 className={styles.heroTitle}>{page.title}</h1>
        {page.subtitle && <p className={styles.heroSubtitle}>{page.subtitle}</p>}
      </div>
      {page.body && (
        <div className={styles.prose}>
          <CmsRichText value={page.body} />
        </div>
      )}
      <CmsPageBlocks blocks={page.blocks} />
    </div>
  );
}
