"use client";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpCircle, ChevronDown } from "lucide-react";
import { useCmsFaq } from "@/lib/useCmsFaq";
import styles from "./PublicPage.module.scss";

interface FaqItem {
  id: string;
  page: string;
  category: string;
  question: string;
  answer: string;
}

export function FaqContent() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("all");

  const fallbackItems = useMemo<FaqItem[]>(
    () => [0, 1, 2, 3, 4, 5].map((index) => ({
      id: `fallback-${index}`,
      page: "faq",
      category: t(`faqPage.items.${index}.category`),
      question: t(`faqPage.items.${index}.q`),
      answer: t(`faqPage.items.${index}.a`),
    })),
    [t],
  );
  const items = useCmsFaq("faq", fallbackItems);
  const categories = useMemo(() => Array.from(new Set(items.map((item) => item.category))), [items]);
  const filtered = activeCategory === "all" ? items : items.filter((item) => item.category === activeCategory);

  return (
    <div className={styles.pageFull}>
      <div className={styles.hero}>
        <div className={styles.heroLabel}>
          <HelpCircle size={13} /> FAQ
        </div>
        <h1 className={styles.heroTitle}>{t("faqPage.title")}</h1>
        <p className={styles.heroSubtitle}>{t("faqPage.subtitle")}</p>
      </div>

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
          const isOpen = open === item.question;
          return (
            <div key={item.id} className={`${styles.faqAccordionItem} ${isOpen ? styles.faqAccordionItemOpen : ""}`}>
              <button
                type="button"
                className={styles.faqAccordionTrigger}
                onClick={() => setOpen(isOpen ? null : item.question)}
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
                  <p className={styles.faqAccordionA}>{item.answer}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
