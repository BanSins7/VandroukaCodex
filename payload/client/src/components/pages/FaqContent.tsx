"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpCircle, ChevronDown } from "lucide-react";
import { hasCmsBody, useCmsPage, type CmsRichTextValue } from "@/lib/useCmsPage";
import { CmsRichText } from "./CmsRichText";
import { CmsPageBlocks } from "./CmsPageBlocks";
import styles from "./PublicPage.module.scss";

type FaqDisplayItem = {
  id: string;
  category: string;
  question: string;
  answer?: string;
  body?: CmsRichTextValue | null;
};

export function FaqContent() {
  const { t } = useTranslation();
  const cmsPage = useCmsPage("faq");
  const [open, setOpen] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("all");

  const fallbackItems = useMemo<FaqDisplayItem[]>(
    () => [0, 1, 2, 3, 4, 5].map((index) => ({
      id: `fallback-${index}`,
      category: t(`faqPage.items.${index}.category`),
      question: t(`faqPage.items.${index}.q`),
      answer: t(`faqPage.items.${index}.a`),
    })),
    [t],
  );

  const cmsFaqItems = useMemo<FaqDisplayItem[]>(() =>
    (cmsPage?.blocks ?? [])
      .filter((block) => block.kind === "faq" && block.title?.trim())
      .map((block) => ({
        id: String(block.id),
        category: block.eyebrow?.trim() || t("common.general", { defaultValue: "Общее" }),
        question: block.title?.trim() || "",
        body: block.body,
      })), [cmsPage?.blocks, t]);

  const items = cmsFaqItems.length ? cmsFaqItems : fallbackItems;
  const categories = useMemo(() => Array.from(new Set(items.map((item) => item.category))), [items]);
  const filtered = activeCategory === "all" ? items : items.filter((item) => item.category === activeCategory);
  const nonFaqBlocks = (cmsPage?.blocks ?? []).filter((block) => block.kind !== "faq");

  return (
    <div className={styles.pageFull}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <HelpCircle size={13} /> FAQ
        </div>
        <h1 className={styles.heroTitle}>{cmsPage?.title || t("faqPage.title")}</h1>
        <p className={styles.heroSubtitle}>{cmsPage?.subtitle || t("faqPage.subtitle")}</p>
      </div>

      {nonFaqBlocks.length > 0 ? (
        <CmsPageBlocks blocks={nonFaqBlocks} />
      ) : hasCmsBody(cmsPage) && (
        <div className={styles.prose}>
          <CmsRichText value={cmsPage?.body} />
        </div>
      )}

      <div className={styles.faqCategoryNav}>
        {["all", ...categories].map((cat) => (
          <button
            key={cat}
            type="button"
            className={`${styles.faqCategoryBtn} ${activeCategory === cat ? styles.faqCategoryBtnActive : ""}`}
            onClick={() => setActiveCategory(cat)}
          >
            {cat === "all" ? t("common.all") : cat}
          </button>
        ))}
      </div>

      <div className={styles.faqAccordion}>
        {filtered.map((item) => {
          const isOpen = open === item.id;
          return (
            <div key={item.id} className={`${styles.faqAccordionItem} ${isOpen ? styles.faqAccordionItemOpen : ""}`}>
              <button
                type="button"
                className={styles.faqAccordionTrigger}
                onClick={() => setOpen(isOpen ? null : item.id)}
                aria-expanded={isOpen}
              >
                <span className={styles.faqAccordionQ}>{item.question}</span>
                <ChevronDown
                  size={16}
                  className={`${styles.faqChevron} ${isOpen ? styles.faqChevronOpen : ""}`}
                  aria-hidden="true"
                />
              </button>
              {isOpen && (
                <div className={styles.faqAccordionBody}>
                  {item.body ? <CmsRichText value={item.body} /> : <p className={styles.faqAccordionA}>{item.answer}</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
