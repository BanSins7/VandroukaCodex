import { create } from "zustand";
import { api } from "@/lib/apiClient";

export interface NewsItem {
  id: string;
  tag: string;
  title: string;
  desc: string;
  time: string;
  image: string;
  body: string[];
}

interface NewsStoreState {
  articles: NewsItem[];
  isLoading: boolean;
  loadRemoteNews: () => Promise<void>;
  getArticle: (id: string) => NewsItem | undefined;
  fetchArticle: (id: string) => Promise<NewsItem | null>;
}

export const useNewsStore = create<NewsStoreState>()((set, get) => ({
  articles: [],
  isLoading: false,
  loadRemoteNews: async () => {
    set({ isLoading: true });
    try {
      const articles = await api.get<NewsItem[]>("/news");
      set({ articles, isLoading: false });
    } catch {
      set({ isLoading: false });
    }
  },
  getArticle: (id) => get().articles.find((article) => article.id === id),
  fetchArticle: async (id) => {
    const cached = get().getArticle(id);
    if (cached) return cached;
    try {
      const article = await api.get<NewsItem>(`/news/${encodeURIComponent(id)}`);
      set((state) => ({
        articles: state.articles.some((item) => item.id === article.id)
          ? state.articles
          : [article, ...state.articles],
      }));
      return article;
    } catch {
      return null;
    }
  },
}));
