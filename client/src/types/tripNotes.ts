import type { LucideIcon } from "lucide-react";

export interface NoteTodoItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface NotePlaceCard {
  id: string;
  icon: LucideIcon;
  name: string;
  description: string;
}

export interface AlesyaNoteBlock {
  id: string;
  type: "tickets" | "restaurant" | "info";
  /** Persisted title string; older notes may ship raw text. */
  title?: string;
  /** i18n key resolved with `t()` — preferred over the legacy `title`. */
  titleKey?: string;
  /** Persisted body string; older notes may ship raw text. */
  body?: string;
  /** i18n key resolved with `t()` — preferred over the legacy `body`. */
  bodyKey?: string;
  /** Persisted button label; older notes may ship raw text. */
  actionLabel?: string;
  /** i18n key resolved with `t()` — preferred over the legacy `actionLabel`. */
  actionLabelKey?: string;
  actionSection?: "booking" | "route" | "budget" | "calendar" | "locations";
}

export interface TripNote {
  id: string;
  title: string;
  preview: string;
  editedMinutesAgo: number;
  intro: string;
  todoSection: string;
  placesSection: string;
  todos: NoteTodoItem[];
  places: NotePlaceCard[];
  activeEditor?: { name: string; color: string };
  alesyaBlocks: AlesyaNoteBlock[];
  showAlesyaBubble?: boolean;
}

export function createEmptyNote(title = ""): TripNote {
  return {
    id: `note-${Date.now()}`,
    title,
    preview: "",
    editedMinutesAgo: 0,
    intro: "",
    todoSection: "",
    placesSection: "",
    todos: [],
    places: [],
    alesyaBlocks: [],
  };
}
