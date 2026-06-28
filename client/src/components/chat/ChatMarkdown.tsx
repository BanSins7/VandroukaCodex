"use client";

import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import styles from "./ChatMarkdown.module.scss";

interface ChatMarkdownProps {
  children: string;
  className?: string;
}

export const ChatMarkdown = memo(function ChatMarkdown({ children, className }: ChatMarkdownProps) {
  if (!children.trim()) return null;

  return (
    <div className={cn(styles.root, className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children: c }) => <p className={styles.p}>{c}</p>,
          ul: ({ children: c }) => <ul className={styles.ul}>{c}</ul>,
          ol: ({ children: c }) => <ol className={styles.ol}>{c}</ol>,
          li: ({ children: c }) => <li className={styles.li}>{c}</li>,
          strong: ({ children: c }) => <strong className={styles.strong}>{c}</strong>,
          h3: ({ children: c }) => <h3 className={styles.h3}>{c}</h3>,
          h4: ({ children: c }) => <h4 className={styles.h4}>{c}</h4>,
          a: ({ href, children: c }) => (
            <a href={href} className={styles.link} target="_blank" rel="noopener noreferrer">
              {c}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
});
