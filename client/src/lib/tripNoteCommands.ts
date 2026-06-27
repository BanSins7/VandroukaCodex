import type { AlesyaNoteBlock, TripNote } from "@/mocks/tripNotesMock";

export type NoteCommandId =
  | "todo"
  | "tickets"
  | "restaurant"
  | "hotel"
  | "budget"
  | "route"
  | "calendar"
  | "locations";

export interface NoteCommand {
  id: NoteCommandId;
  labelKey: string;
  fallback: string;
  keywords: string[];
}

export const NOTE_COMMANDS: NoteCommand[] = [
  {
    id: "todo",
    labelKey: "tripWorkspace.notes.commands.todo",
    fallback: "Добавить пункт списка",
    keywords: ["todo", "task", "пункт", "список"],
  },
  {
    id: "tickets",
    labelKey: "tripWorkspace.notes.commands.tickets",
    fallback: "Найти билеты (Алеся)",
    keywords: ["tickets", "билет", "театр", "opera"],
  },
  {
    id: "restaurant",
    labelKey: "tripWorkspace.notes.commands.restaurant",
    fallback: "Подобрать рестораны (Алеся)",
    keywords: ["restaurant", "ресторан", "еда", "ужин", "обед"],
  },
  {
    id: "hotel",
    labelKey: "tripWorkspace.notes.commands.hotel",
    fallback: "Перейти к бронированию отеля",
    keywords: ["hotel", "отель", "бронь", "booking"],
  },
  {
    id: "budget",
    labelKey: "tripWorkspace.notes.commands.budget",
    fallback: "Открыть бюджет",
    keywords: ["budget", "бюджет", "деньги"],
  },
  {
    id: "route",
    labelKey: "tripWorkspace.notes.commands.route",
    fallback: "Открыть маршрут",
    keywords: ["route", "маршрут"],
  },
  {
    id: "calendar",
    labelKey: "tripWorkspace.notes.commands.calendar",
    fallback: "Открыть календарь",
    keywords: ["calendar", "календарь", "расписание"],
  },
  {
    id: "locations",
    labelKey: "tripWorkspace.notes.commands.locations",
    fallback: "Каталог локаций",
    keywords: ["locations", "места", "локации", "place"],
  },
];

export function filterNoteCommands(query: string): NoteCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return NOTE_COMMANDS;
  return NOTE_COMMANDS.filter(
    (cmd) =>
      cmd.id.includes(q) ||
      cmd.keywords.some((kw) => kw.includes(q) || q.includes(kw)) ||
      cmd.fallback.toLowerCase().includes(q)
  );
}

export interface NoteCommandResult {
  note?: TripNote;
  navigateSection?: string;
  focusTodo?: boolean;
  toastKey?: string;
  toastFallback?: string;
}

function appendBlock(note: TripNote, block: AlesyaNoteBlock): TripNote {
  if (note.alesyaBlocks.some((b) => b.type === block.type)) return note;
  return {
    ...note,
    editedMinutesAgo: 0,
    alesyaBlocks: [...note.alesyaBlocks, block],
    showAlesyaBubble: block.type === "tickets" ? false : note.showAlesyaBubble,
  };
}

export function runNoteCommand(commandId: NoteCommandId, note: TripNote): NoteCommandResult {
  switch (commandId) {
    case "todo":
      return { focusTodo: true };

    case "tickets":
      return {
        note: appendBlock(note, {
          id: `alesya-${Date.now()}`,
          type: "tickets",
          title: "Билеты в Оперный театр",
          body: "«Лебединое озеро» — пт 19:00, партер от 45 BYN (2 места), балкон от 28 BYN (4 места).",
          actionLabel: "К бронированию",
          actionSection: "booking",
        }),
        toastKey: "tripWorkspace.notes.ticketsFound",
        toastFallback: "Алеся нашла билеты — результат добавлен в заметку",
      };

    case "restaurant":
      return {
        note: appendBlock(note, {
          id: `alesya-${Date.now()}`,
          type: "restaurant",
          title: "Рестораны рядом с маршрутом",
          body: "Vasilki — драники и белорусская кухня. Kamyanitsa — уютный зал у Троицкого. Grand Café — для праздничного ужина.",
          actionLabel: "К локациям",
          actionSection: "locations",
        }),
        toastKey: "tripWorkspace.notes.restaurantsFound",
        toastFallback: "Алеся подобрала рестораны",
      };

    case "hotel":
      return { navigateSection: "booking" };

    case "budget":
      return { navigateSection: "budget" };

    case "route":
      return { navigateSection: "route" };

    case "calendar":
      return { navigateSection: "calendar" };

    case "locations":
      return { navigateSection: "locations" };

    default:
      return {};
  }
}
