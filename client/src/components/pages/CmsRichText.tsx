"use client";

import { Fragment, type ReactNode } from "react";
import type { CmsRichTextNode, CmsRichTextValue } from "@/lib/useCmsPage";
import { normalizeSafeCmsActionHref } from "@/lib/cmsUrl";
import styles from "./PublicPage.module.scss";

function renderText(node: CmsRichTextNode, key: string): ReactNode {
  let content: ReactNode = node.text ?? "";
  const format = typeof node.format === "number" ? node.format : 0;

  if (format & 1) content = <strong>{content}</strong>;
  if (format & 2) content = <em>{content}</em>;
  if (format & 8) content = <u>{content}</u>;
  if (format & 16) content = <code>{content}</code>;

  return <Fragment key={key}>{content}</Fragment>;
}

function renderChildren(node: CmsRichTextNode, keyPrefix: string): ReactNode[] {
  return (node.children ?? []).map((child, index) => renderNode(child, `${keyPrefix}-${index}`));
}

function renderNode(node: CmsRichTextNode, key: string): ReactNode {
  switch (node.type) {
    case "root":
      return <Fragment key={key}>{renderChildren(node, key)}</Fragment>;
    case "text":
      return renderText(node, key);
    case "linebreak":
      return <br key={key} />;
    case "heading": {
      const allowedTags = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
      const tag = allowedTags.has(String(node.tag)) ? String(node.tag) : "h2";
      if (tag === "h1") return <h1 key={key} className={styles.cmsHeading1}>{renderChildren(node, key)}</h1>;
      if (tag === "h3") return <h3 key={key} className={styles.cmsHeading3}>{renderChildren(node, key)}</h3>;
      if (tag === "h4") return <h4 key={key} className={styles.cmsHeading3}>{renderChildren(node, key)}</h4>;
      if (tag === "h5") return <h5 key={key} className={styles.cmsHeading3}>{renderChildren(node, key)}</h5>;
      if (tag === "h6") return <h6 key={key} className={styles.cmsHeading3}>{renderChildren(node, key)}</h6>;
      return <h2 key={key} className={styles.cmsHeading2}>{renderChildren(node, key)}</h2>;
    }
    case "paragraph":
      return <p key={key} className={styles.cmsParagraph}>{renderChildren(node, key)}</p>;
    case "quote":
      return <blockquote key={key} className={styles.cmsQuote}>{renderChildren(node, key)}</blockquote>;
    case "list": {
      const ordered = node.listType === "number" || node.tag === "ol";
      return ordered
        ? <ol key={key} className={styles.cmsList}>{renderChildren(node, key)}</ol>
        : <ul key={key} className={styles.cmsList}>{renderChildren(node, key)}</ul>;
    }
    case "listitem":
      return <li key={key}>{renderChildren(node, key)}</li>;
    case "link":
    case "autolink": {
      const href = normalizeSafeCmsActionHref(node.fields?.url ?? node.url);
      if (!href) return <Fragment key={key}>{renderChildren(node, key)}</Fragment>;
      const newTab = Boolean(node.fields?.newTab);
      return (
        <a
          key={key}
          href={href}
          target={newTab ? "_blank" : undefined}
          rel={newTab ? "noreferrer noopener" : undefined}
        >
          {renderChildren(node, key)}
        </a>
      );
    }
    default:
      return <Fragment key={key}>{renderChildren(node, key)}</Fragment>;
  }
}

export function CmsRichText({ value }: { value: CmsRichTextValue | null | undefined }) {
  if (!value?.root) return null;
  return <div className={styles.cmsRichText}>{renderNode(value.root, "root")}</div>;
}
