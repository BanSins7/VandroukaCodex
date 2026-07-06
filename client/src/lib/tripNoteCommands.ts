import type { AlesyaNoteBlock, TripNote } from "@/types/tripNotes";
import i18n from "@/i18n/config";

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
  keywords: string[];
}

export const NOTE_COMMANDS: NoteCommand[] = [
  {
    id: "todo",
    labelKey: "tripWorkspace.notes.commands.todo",
    keywords: ["todo", "task", "пункт", "список"],
  },
  {
    id: "tickets",
    labelKey: "tripWorkspace.notes.commands.tickets",
    keywords: ["tickets", "билет", "театр", "opera"],
  },
  {
    id: "restaurant",
    labelKey: "tripWorkspace.notes.commands.restaurant",
    keywords: ["restaurant", "ресторан", "еда", "ужин", "обед"],
  },
  {
    id: "hotel",
    labelKey: "tripWorkspace.notes.commands.hotel",
    keywords: ["hotel", "отель", "бронь", "booking"],
  },
  {
    id: "budget",
    labelKey: "tripWorkspace.notes.commands.budget",
    keywords: ["budget", "бюджет", "деньги"],
  },
  {
    id: "route",
    labelKey: "tripWorkspace.notes.commands.route",
    keywords: ["route", "маршрут"],
  },
  {
    id: "calendar",
    labelKey: "tripWorkspace.notes.commands.calendar",
    keywords: ["calendar", "календарь", "расписание"],
  },
  {
    id: "locations",
    labelKey: "tripWorkspace.notes.commands.locations",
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
      i18n.t(cmd.labelKey).toLowerCase().includes(q)
  );
}

export interface NoteCommandResult {
  note?: TripNote;
  navigateSection?: string;
  focusTodo?: boolean;
  toastKey?: string;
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
          titleKey: "tripWorkspace.notes.ticketsTitle",
          bodyKey: "tripWorkspace.notes.ticketsBody",
          actionLabelKey: "tripWorkspace.notes.ticketsAction",
          actionSection: "booking",
        }),
        toastKey: "tripWorkspace.notes.ticketsFound",
      };

    case "restaurant":
      return {
        note: appendBlock(note, {
          id: `alesya-${Date.now()}`,
          type: "restaurant",
          titleKey: "tripWorkspace.notes.restaurantsTitle",
          bodyKey: "tripWorkspace.notes.restaurantsBody",
          actionLabelKey: "tripWorkspace.notes.restaurantsAction",
          actionSection: "locations",
        }),
        toastKey: "tripWorkspace.notes.restaurantsFound",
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
