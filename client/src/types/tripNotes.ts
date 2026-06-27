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
  title: string;
  body: string;
  actionLabel?: string;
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

export function createEmptyNote(title = "Новая заметка"): TripNote {
  return {
    id: `note-${Date.now()}`,
    title,
    preview: "",
    editedMinutesAgo: 0,
    intro: "",
    todoSection: "To Do",
    placesSection: "Places",
    todos: [],
    places: [],
    alesyaBlocks: [],
  };
}
