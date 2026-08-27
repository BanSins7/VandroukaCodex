"use client";

import Link from "next/link";
import { useCmsSiteContent } from "@/contexts/CmsSiteContentContext";
import { cmsMediaForSlot, isExternalCmsHref } from "@/lib/cmsSiteContent";
import { withLocale } from "@/i18n/locales";
import { normalizeSafeCmsActionHref } from "@/lib/cmsUrl";
import type { CmsPageBlock } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import styles from "./PublicPage.module.scss";

function BlockAction({ block, locale }: { block: CmsPageBlock; locale: "ru" | "be" | "en" | "zh" }) {
  const href = normalizeSafeCmsActionHref(block.cta_href);
  const label = block.cta_label?.trim();
  if (!href || !label) return null;
  const actionHref = href.startsWith("/") ? withLocale(href, locale) : href;
  const external = isExternalCmsHref(href);
  if (external || block.cta_external) {
    const newTab = Boolean(block.cta_external) || /^https:\/\//i.test(href);
    return <a className={styles.cmsBlockButton} href={actionHref} {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{label}</a>;
  }
  return <Link className={styles.cmsBlockButton} href={actionHref}>{label}</Link>;
}

export function CmsPageBlocks({ blocks, excludeKinds = [] }: { blocks?: CmsPageBlock[]; excludeKinds?: CmsPageBlock["kind"][] }) {
  const { media, locale } = useCmsSiteContent();
  const visible = [...(blocks ?? [])]
    .filter((block) => !excludeKinds.includes(block.kind))
    .sort((left, right) => Number(left.position ?? 0) - Number(right.position ?? 0));

  if (!visible.length) return null;

  return (
    <div className={styles.cmsBlocks}>
      {visible.map((block) => {
        const mediaItem = block.media_slot ? media[block.media_slot] : undefined;
        const mediaUrl = block.media_slot ? cmsMediaForSlot(media, block.media_slot) : "";
        if (block.kind === "faq") {
          return (
            <details className={styles.cmsFaqBlock} key={block.id}>
              <summary>{block.title || "FAQ"}</summary>
              <CmsRichText value={block.body} />
            </details>
          );
        }
        return (
          <section
            key={block.id}
            className={`${styles.cmsBlock} ${block.kind === "callout" ? styles.cmsBlockCallout : ""} ${block.kind === "cta" ? styles.cmsBlockCta : ""}`}
          >
            {block.eyebrow && <span className={styles.cmsBlockEyebrow}>{block.eyebrow}</span>}
            {mediaUrl && block.kind === "image" && (
              <figure className={styles.cmsBlockFigure}>
                <img className={styles.cmsBlockImage} src={mediaUrl} alt={mediaItem?.alt || block.title || ""} />
                {mediaItem?.attribution && <figcaption className={styles.cmsBlockAttribution}>{mediaItem.attribution}</figcaption>}
              </figure>
            )}
            {block.title && <h2 className={styles.cmsBlockTitle}>{block.title}</h2>}
            <CmsRichText value={block.body} />
            <BlockAction block={block} locale={locale} />
          </section>
        );
      })}
    </div>
  );
}
