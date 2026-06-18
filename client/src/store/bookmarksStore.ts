import { create } from "zustand";
import { persist } from "zustand/middleware";

interface BookmarksState {
  savedIds: string[];
  toggleSave: (id: string) => void;
  isSaved: (id: string) => boolean;
}

export const useBookmarksStore = create<BookmarksState>()(
  persist(
    (set, get) => ({
      savedIds: [],
      toggleSave: (id) => {
        const ids = get().savedIds;
        set({
          savedIds: ids.includes(id)
            ? ids.filter((s) => s !== id)
            : [...ids, id],
        });
      },
      isSaved: (id) => get().savedIds.includes(id),
    }),
    { name: "vandrouka.bookmarks" }
  )
);
