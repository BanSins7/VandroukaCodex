import { Coffee, MapPin, UtensilsCrossed } from "lucide-react";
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

function cloneNote(note: TripNote): TripNote {
  return {
    ...note,
    todos: note.todos.map((t) => ({ ...t })),
    places: note.places.map((p) => ({ ...p })),
    alesyaBlocks: note.alesyaBlocks.map((b) => ({ ...b })),
  };
}

export const MOCK_TRIP_NOTES: TripNote[] = [
  {
    id: "note-brainstorm",
    title: "Мозговой штурм",
    preview: "Идеи на неделю в Минске — Немига, Верхний город, Оперный театр…",
    editedMinutesAgo: 5,
    intro:
      "Привет! Давайте скидывать идеи на нашу неделю в Минске. Думаю, точно нужно выделить день на Немигу и Верхний город.",
    todoSection: "To Do / Pack",
    placesSection: "Places to Eat",
    activeEditor: { name: "Anna", color: "#ec4899" },
    showAlesyaBubble: true,
    todos: [
      { id: "todo-opera", label: "Купить билеты в Оперный театр (идёт «Лебединое озеро»!)", checked: false },
      { id: "todo-airbnb", label: "Подтвердить Airbnb в Троицком предместье", checked: true },
      { id: "todo-shoes", label: "Взять удобную обувь для прогулок", checked: false },
    ],
    places: [
      {
        id: "place-vasilki",
        icon: UtensilsCrossed,
        name: "Vasilki",
        description: "Традиционная белорусская кухня. Обязательно попробуйте драники!",
      },
      {
        id: "place-zerno",
        icon: Coffee,
        name: "Zerno",
        description: "Отличный specialty coffee рядом с площадью Победы.",
      },
    ],
    alesyaBlocks: [],
  },
  {
    id: "note-packing",
    title: "Чек-лист перед выездом",
    preview: "Документы, зарядки, аптечка, удобная обувь…",
    editedMinutesAgo: 120,
    intro: "Финальный список перед вылетом — отмечайте по мере сборов.",
    todoSection: "Сборы",
    placesSection: "Где купить",
    todos: [
      { id: "todo-docs", label: "Паспорта и страховки", checked: true },
      { id: "todo-chargers", label: "Зарядки и power bank", checked: false },
      { id: "todo-pharmacy", label: "Аптечка", checked: false },
    ],
    places: [
      {
        id: "place-pharmacy",
        icon: MapPin,
        name: "Аптека 36.6",
        description: "Круглосуточно у метро Немига — если что-то забыли.",
      },
    ],
    alesyaBlocks: [],
  },
  {
    id: "note-ideas",
    title: "Идеи от группы",
    preview: "Mir Castle, Nesvizh, вечерняя прогулка по набережной…",
    editedMinutesAgo: 1440,
    intro: "Сюда кидаем все идеи — потом перенесём лучшие в маршрут.",
    todoSection: "Голосование",
    placesSection: "Кандидаты в маршрут",
    todos: [
      { id: "todo-mir", label: "Поездка в Мирский замок", checked: false },
      { id: "todo-river", label: "Вечерняя прогулка по Свислочи", checked: false },
    ],
    places: [
      {
        id: "place-nesvizh",
        icon: MapPin,
        name: "Nesvizh Palace",
        description: "Предложение от Дмитрия — полный день с экскурсией.",
      },
    ],
    alesyaBlocks: [],
  },
];

export function createInitialTripNotes(): TripNote[] {
  return MOCK_TRIP_NOTES.map(cloneNote);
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

/** @deprecated use MOCK_TRIP_NOTES */
export const DEFAULT_TRIP_NOTES = MOCK_TRIP_NOTES[0];
