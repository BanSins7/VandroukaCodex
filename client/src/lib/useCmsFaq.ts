import { useEffect, useState } from "react";

export type CmsFaqItem = {
  id: string;
  page: string;
  category: string;
  question: string;
  answer: string;
};

export function useCmsFaq(page: "faq" | "pricing" | "profile-support", fallback: CmsFaqItem[]) {
  const [items, setItems] = useState<CmsFaqItem[]>(fallback);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/faq?page=${encodeURIComponent(page)}`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (Array.isArray(payload?.items) && payload.items.length > 0) setItems(payload.items);
      })
      .catch((error) => {
        if (error instanceof Error && error.name !== "AbortError") console.warn(`[faq/${page}] CMS fallback`, error);
      });
    return () => controller.abort();
  }, [page]);

  return items;
}
